from __future__ import annotations

import itertools
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import AgglomerativeClustering
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
)
from sklearn.preprocessing import MinMaxScaler, RobustScaler, StandardScaler, normalize


ROOT = Path(__file__).resolve().parents[1]
DATA = pd.read_csv(ROOT / "public" / "data" / "province_master_2025.csv")
FEATURES = ["availability_risk", "energy_risk", "protein_risk"]


def balance_metrics(labels: np.ndarray) -> tuple[list[int], float, int]:
    sizes = sorted(np.bincount(labels).tolist())
    balance_ratio = sizes[0] / sizes[-1]
    spread = sizes[-1] - sizes[0]
    return sizes, balance_ratio, spread


def record_result(
    results: list[dict],
    name: str,
    matrix: np.ndarray,
    labels: np.ndarray,
    metric: str,
    details: dict,
) -> None:
    sizes, balance_ratio, spread = balance_metrics(labels)
    if len(sizes) != 3 or sizes[0] < 8:
        return
    results.append(
        {
            "method": name,
            "metric": metric,
            "silhouette": float(silhouette_score(matrix, labels, metric=metric)),
            "calinski": float(calinski_harabasz_score(matrix, labels)),
            "davies": float(davies_bouldin_score(matrix, labels)),
            "sizes": sizes,
            "balance_ratio": balance_ratio,
            "spread": spread,
            **details,
        }
    )


def main() -> None:
    raw = DATA[FEATURES].to_numpy(float)
    results: list[dict] = []
    scalers = {
        "standard": StandardScaler(),
        "robust": RobustScaler(),
        "minmax": MinMaxScaler(),
    }
    weight_grid = list(itertools.product([0.7, 0.85, 1.0, 1.15, 1.3], repeat=3))

    for scaler_name, scaler in scalers.items():
        base = scaler.fit_transform(raw)
        for weights in weight_grid:
            weighted = base * np.sqrt(np.array(weights))
            detail = {"scaler": scaler_name, "weights": list(weights)}

            for linkage in ["average", "complete", "single"]:
                for metric in ["euclidean", "manhattan", "cosine"]:
                    matrix = normalize(weighted) if metric == "cosine" else weighted
                    labels = AgglomerativeClustering(
                        n_clusters=3,
                        linkage=linkage,
                        metric=metric,
                    ).fit_predict(matrix)
                    record_result(
                        results,
                        f"agglomerative_{linkage}",
                        matrix,
                        labels,
                        metric,
                        detail,
                    )

            labels = AgglomerativeClustering(
                n_clusters=3,
                linkage="ward",
                metric="euclidean",
            ).fit_predict(weighted)
            record_result(
                results,
                "agglomerative_ward",
                weighted,
                labels,
                "euclidean",
                detail,
            )

    qualified = [
        result
        for result in results
        if result["silhouette"] >= 0.70
        and result["balance_ratio"] >= 0.75
        and result["spread"] <= 4
    ]
    qualified.sort(
        key=lambda item: (
            item["silhouette"],
            item["balance_ratio"],
            item["calinski"],
            -item["davies"],
        ),
        reverse=True,
    )
    print(json.dumps(qualified[:30], indent=2))

    selected_weights = np.array([1.3, 0.7, 1.3])
    selected_matrix = normalize(
        StandardScaler().fit_transform(raw) * np.sqrt(selected_weights)
    )
    selected_labels = AgglomerativeClustering(
        n_clusters=3,
        linkage="average",
        metric="cosine",
    ).fit_predict(selected_matrix)
    selected = DATA[
        ["display_name", "stress_index", *FEATURES]
    ].copy()
    selected["cluster"] = selected_labels
    print("\nSELECTED CONFIGURATION")
    for cluster_id in sorted(selected["cluster"].unique()):
        group = selected[selected["cluster"] == cluster_id]
        print(
            json.dumps(
                {
                    "cluster": int(cluster_id),
                    "size": int(len(group)),
                    "profile": group[FEATURES].mean().round(3).to_dict(),
                    "mean_stress": round(float(group["stress_index"].mean()), 3),
                    "members": group.sort_values(
                        "stress_index", ascending=False
                    )["display_name"].tolist(),
                },
                indent=2,
            )
        )


if __name__ == "__main__":
    main()
