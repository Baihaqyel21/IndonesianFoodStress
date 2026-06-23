from __future__ import annotations

import json
import math
import re
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import chi2, pearsonr, spearmanr
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.decomposition import PCA
from sklearn.impute import KNNImputer
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    mean_absolute_error,
    mean_squared_error,
    silhouette_score,
)
from sklearn.preprocessing import MinMaxScaler, RobustScaler, StandardScaler, normalize
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.statespace.sarimax import SARIMAX

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)
RAW = ROOT / "data" / "raw"
CORE = RAW / "core"
DIAGNOSTICS = RAW / "diagnostics"
BENCHMARKS = RAW / "benchmarks"
SPATIAL = RAW / "spatial"

MONTHS = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
]
MONTH_NO = {month: index + 1 for index, month in enumerate(MONTHS)}
CORE_COMMODITIES = [
    "Beras Medium",
    "Beras Premium",
    "Telur Ayam Ras",
    "Daging Ayam Ras",
    "Cabai Merah Keriting",
    "Cabai Rawit Merah",
    "Bawang Merah",
    "Bawang Putih (Bonggol)",
    "Minyak Goreng Kemasan",
    "Gula Pasir Lokal/Curah",
]


def normalize_province(value: object) -> str:
    name = re.sub(r"\s+", " ", str(value).strip().upper())
    aliases = {
        "D.I YOGYAKARTA": "DI YOGYAKARTA",
        "DAERAH ISTIMEWA YOGYAKARTA": "DI YOGYAKARTA",
        "NANGGROE ACEH DARUSSALAM": "ACEH",
        "KEP. BANGKA BELITUNG": "KEPULAUAN BANGKA BELITUNG",
        "BANGKA BELITUNG": "KEPULAUAN BANGKA BELITUNG",
        "KALIMANTAN UTARA 1)": "KALIMANTAN UTARA",
    }
    return aliases.get(name, name)


def display_name(value: str) -> str:
    special = {"DKI JAKARTA": "DKI Jakarta", "DI YOGYAKARTA": "DI Yogyakarta"}
    return special.get(value, value.title())


def parse_rupiah(series: pd.Series) -> pd.Series:
    values = (
        series.astype(str)
        .str.replace("Rp", "", regex=False)
        .str.replace(",", "", regex=False)
        .str.replace(r"\s+", "", regex=True)
        .replace({"-": np.nan, "nan": np.nan, "": np.nan})
    )
    parsed = pd.to_numeric(values, errors="coerce")
    return parsed.mask(parsed <= 0)


def minmax_risk(series: pd.Series, inverse: bool = False) -> pd.Series:
    clean = series.astype(float)
    lo, hi = clean.min(), clean.max()
    result = pd.Series(50.0, index=series.index) if hi == lo else (clean - lo) / (hi - lo) * 100
    return 100 - result if inverse else result


def json_dump(path: Path, data: object) -> None:
    path.write_text(
        json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
        encoding="utf-8",
    )


def load_cross_section() -> tuple[pd.DataFrame, dict]:
    ikp = pd.read_csv(CORE / "ikp_2025.csv")
    ikp["province"] = ikp["PROVINSI"].map(normalize_province)
    master = ikp[["KODE PROV", "province", "IKP", "PERINGKAT"]].rename(
        columns={"KODE PROV": "province_code", "IKP": "food_security_index", "PERINGKAT": "ikp_rank"}
    )
    master["province_code"] = master["province_code"].astype(int).astype(str)

    poverty = pd.read_csv(CORE / "poverty_2025.csv")
    poverty["province"] = poverty["Provinsi"].map(normalize_province)
    poverty = poverty[poverty["province"].isin(master["province"])]
    poverty = poverty[
        ["province", "Persentase Penduduk Miskin - September", "Jumlah Penduduk Miskin - September (ribu) (Ribu)"]
    ].rename(
        columns={
            "Persentase Penduduk Miskin - September": "poverty_pct",
            "Jumlah Penduduk Miskin - September (ribu) (Ribu)": "poor_population_thousand",
        }
    )

    population = pd.read_csv(CORE / "population_2025.csv")
    population["province"] = population["Provinsi"].map(normalize_province)
    population = population[population["province"].isin(master["province"])]
    population = population[
        [
            "province",
            "Jumlah Penduduk (Ribu)",
            "Kepadatan Penduduk per km persegi (Km2)",
            "Laju Pertumbuhan Penduduk per Tahun",
        ]
    ].rename(
        columns={
            "Jumlah Penduduk (Ribu)": "population_thousand",
            "Kepadatan Penduduk per km persegi (Km2)": "population_density",
            "Laju Pertumbuhan Penduduk per Tahun": "population_growth",
        }
    )

    rice = pd.read_csv(CORE / "rice_production_2025.csv")
    rice["province"] = rice["Provinsi"].map(normalize_province)
    rice = rice[rice["province"].isin(master["province"])]
    rice = rice[
        [
            "province",
            "Luas Panen Tanaman Padi (ha) (Ha)",
            "Produktivitas Tanaman Padi (ku/ha) (Ku/ha)",
            "Rekap Produksi Padi (ton) (Ton)",
        ]
    ].rename(
        columns={
            "Luas Panen Tanaman Padi (ha) (Ha)": "rice_harvested_area_ha",
            "Produktivitas Tanaman Padi (ku/ha) (Ku/ha)": "rice_productivity",
            "Rekap Produksi Padi (ton) (Ton)": "rice_production_ton",
        }
    )

    energy = pd.read_csv(CORE / "energy_consumption_2018_2025.csv")
    energy = energy[energy["Tahun"] == 2025].copy()
    energy["province"] = energy["Nama Provinsi"].map(normalize_province)
    energy = energy[["province", "Konsumsi Energi (kkal/kap/hari)"]].rename(
        columns={"Konsumsi Energi (kkal/kap/hari)": "energy_kcal"}
    )

    protein = pd.read_csv(CORE / "protein_consumption_2018_2025.csv")
    protein = protein[protein["Tahun"] == 2025].copy()
    protein["province"] = protein["Nama Provinsi"].map(normalize_province)
    protein = protein[["province", "Konsumsi Protein (gram/kap/hari)"]].rename(
        columns={"Konsumsi Protein (gram/kap/hari)": "protein_gram"}
    )

    expenditure = pd.read_csv(
        CORE / "food_expenditure_2011_2025.csv",
        skiprows=4,
        header=None,
        encoding="utf-8-sig",
    )
    expenditure["province"] = expenditure[0].map(normalize_province)
    expenditure = expenditure[expenditure["province"].isin(master["province"])].copy()
    for column, target in [(15, "food_expenditure"), (30, "nonfood_expenditure"), (45, "total_expenditure")]:
        expenditure[target] = pd.to_numeric(
            expenditure[column].astype(str).str.replace(r"\s+", "", regex=True).replace("-", np.nan),
            errors="coerce",
        )
    expenditure["food_expenditure_share"] = expenditure["food_expenditure"] / expenditure["total_expenditure"]
    expenditure = expenditure[
        ["province", "food_expenditure", "nonfood_expenditure", "total_expenditure", "food_expenditure_share"]
    ]

    for frame in [poverty, population, rice, energy, protein, expenditure]:
        master = master.merge(frame, on="province", how="left", validate="one_to_one")

    master["rice_production_per_capita_kg"] = (
        master["rice_production_ton"] * 1000 / (master["population_thousand"] * 1000)
    )
    missing = master.isna().sum()
    report = {
        "province_count": int(len(master)),
        "missing_cross_section": {key: int(value) for key, value in missing.items() if value},
    }
    return master, report


def load_and_impute_prices() -> tuple[pd.DataFrame, dict]:
    source = CORE / "consumer_prices_province_2021_2026.csv"
    prices = pd.read_csv(source, encoding="utf-8-sig")
    for column in ["Nama Provinsi", "Komoditas", "Bulan"]:
        prices[column] = prices[column].astype(str).str.strip()
    prices["province"] = prices["Nama Provinsi"].map(normalize_province)
    prices["price"] = parse_rupiah(prices["Harga"])
    prices["month_no"] = prices["Bulan"].map(MONTH_NO)
    prices = prices[(prices["Tahun"] == 2025) & prices["month_no"].notna()].copy()
    prices = (
        prices.groupby(["Kode Provinsi", "province", "Komoditas", "Tahun", "Bulan", "month_no"], as_index=False)[
            "price"
        ]
        .mean()
        .sort_values(["Komoditas", "province", "month_no"])
    )

    validation_rows = []
    selected_k = {}
    rng_seeds = range(3000, 3020)
    for commodity in CORE_COMMODITIES:
        subset = prices[prices["Komoditas"] == commodity]
        matrix = (
            subset.pivot_table(index="province", columns="Bulan", values="price", aggfunc="mean")
            .reindex(columns=MONTHS)
            .sort_index()
        )
        array = matrix.to_numpy(float)
        masks = []
        for seed in rng_seeds:
            rng = np.random.default_rng(seed)
            known = np.argwhere(~np.isnan(array))
            selected = known[rng.choice(len(known), max(1, int(0.08 * len(known))), replace=False)]
            masked = array.copy()
            coordinates = []
            for row, column in selected:
                if np.count_nonzero(~np.isnan(masked[row])) > 6:
                    coordinates.append((row, column))
                    masked[row, column] = np.nan
            masks.append((masked, coordinates))

        candidates = []
        for neighbors in range(2, 11):
            actual_values, predicted_values = [], []
            for masked, coordinates in masks:
                predicted = KNNImputer(n_neighbors=neighbors, weights="distance").fit_transform(masked)
                for row, column in coordinates:
                    if np.isfinite(predicted[row, column]):
                        actual_values.append(array[row, column])
                        predicted_values.append(predicted[row, column])
            actual = np.array(actual_values)
            predicted = np.array(predicted_values)
            mape = np.mean(np.abs((predicted - actual) / actual)) * 100
            candidates.append((mape, neighbors, mean_absolute_error(actual, predicted)))
        best_mape, best_k, best_mae = min(candidates)
        selected_k[commodity] = best_k
        validation_rows.append(
            {
                "commodity": commodity,
                "best_k": int(best_k),
                "mae": round(float(best_mae), 2),
                "mape": round(float(best_mape), 3),
                "accuracy": round(float(100 - best_mape), 3),
                "passed": bool(best_mape <= 10),
            }
        )

    prices["imputed"] = False
    completed_parts = []
    for commodity, subset in prices[prices["Komoditas"].isin(CORE_COMMODITIES)].groupby("Komoditas", sort=False):
        matrix = (
            subset.pivot_table(index="province", columns="Bulan", values="price", aggfunc="mean")
            .reindex(columns=MONTHS)
            .sort_index()
        )
        neighbors = selected_k.get(commodity, 3)
        completed = KNNImputer(n_neighbors=min(neighbors, max(2, len(matrix) - 1)), weights="distance").fit_transform(
            matrix
        )
        completed = pd.DataFrame(completed, index=matrix.index, columns=matrix.columns)
        long = completed.stack().rename("price_imputed").reset_index()
        long.columns = ["province", "Bulan", "price_imputed"]
        original = subset[["province", "Bulan", "price"]]
        long = long.merge(original, on=["province", "Bulan"], how="left")
        long["Komoditas"] = commodity
        long["imputed"] = long["price"].isna()
        long["price"] = long["price"].fillna(long["price_imputed"])
        long["month_no"] = long["Bulan"].map(MONTH_NO)
        completed_parts.append(long[["province", "Komoditas", "Bulan", "month_no", "price", "imputed"]])
    completed_prices = pd.concat(completed_parts, ignore_index=True)

    validation = pd.DataFrame(validation_rows)
    report = {
        "source": source.name,
        "observations_2025": int(len(prices)),
        "december_rows": int(len(prices[prices["Bulan"] == "Desember"])),
        "original_missing_or_invalid": int(prices["price"].isna().sum()),
        "imputed_rows": int(completed_prices["imputed"].sum()),
        "knn_validation": validation.to_dict("records"),
        "knn_gate_passed": bool(validation["passed"].all()),
    }
    return completed_prices, report


def build_index(master: pd.DataFrame, prices: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    core = prices[prices["Komoditas"].isin(CORE_COMMODITIES)].copy()
    national_medians = core.groupby("Komoditas")["price"].median()
    core["relative_price"] = core.apply(lambda row: row["price"] / national_medians[row["Komoditas"]], axis=1)
    relative = core.groupby("province")["relative_price"].mean().rename("relative_price_level")
    volatility = (
        core.groupby(["province", "Komoditas"])["price"]
        .agg(lambda values: float(values.std(ddof=0) / values.mean()) if values.mean() else 0)
        .groupby("province")
        .mean()
        .rename("price_volatility")
    )
    annual = (
        core.groupby(["province", "Komoditas"])
        .agg(annual_average=("price", "mean"), annual_median=("price", "median"), annual_max=("price", "max"))
        .reset_index()
    )
    master = master.merge(relative, on="province", how="left").merge(volatility, on="province", how="left")
    master["price_level_risk"] = minmax_risk(master["relative_price_level"])
    master["volatility_risk"] = minmax_risk(master["price_volatility"])
    master["price_pressure"] = master["price_level_risk"] * 0.75 + master["volatility_risk"] * 0.25
    master["food_security_risk"] = minmax_risk(master["food_security_index"], inverse=True)
    master["availability_risk"] = minmax_risk(master["rice_production_per_capita_kg"], inverse=True)
    master["socioeconomic_vulnerability"] = minmax_risk(master["poverty_pct"])
    master["affordability_burden"] = minmax_risk(master["food_expenditure_share"])
    master["energy_risk"] = minmax_risk(master["energy_kcal"], inverse=True)
    master["protein_risk"] = minmax_risk(master["protein_gram"], inverse=True)
    master["consumption_quality_risk"] = (master["energy_risk"] + master["protein_risk"]) / 2
    master["access_risk"] = (
        master["socioeconomic_vulnerability"] + master["affordability_burden"]
    ) / 2
    master["utilization_risk"] = master["consumption_quality_risk"]
    master["stability_risk"] = master["price_pressure"]
    components = [
        "availability_risk",
        "access_risk",
        "utilization_risk",
        "stability_risk",
    ]
    weights = np.array([0.25, 0.25, 0.25, 0.25])
    master["stress_index"] = master[components].to_numpy().dot(weights)
    master["rank"] = master["stress_index"].rank(method="min", ascending=False).astype(int)
    master["risk_category"] = pd.cut(
        master["stress_index"],
        bins=[-np.inf, 25, 50, 75, np.inf],
        labels=["Low Stress", "Moderate Stress", "High Stress", "Very High Stress"],
        right=False,
    ).astype(str)
    master["display_name"] = master["province"].map(display_name)
    benchmark_pearson = pearsonr(master["stress_index"], master["food_security_risk"])
    benchmark_spearman = spearmanr(master["stress_index"], master["food_security_risk"])
    benchmark_mae = np.mean(np.abs(master["stress_index"] - master["food_security_risk"]))

    pca_features = [
        "price_pressure",
        "availability_risk",
        "socioeconomic_vulnerability",
        "affordability_burden",
        "energy_risk",
        "protein_risk",
    ]
    pca_array = master[pca_features].to_numpy(float)
    scaled = StandardScaler().fit_transform(pca_array)
    correlation = np.corrcoef(scaled, rowvar=False)
    inv_correlation = np.linalg.pinv(correlation)
    partial = np.zeros_like(correlation)
    for i in range(len(pca_features)):
        for j in range(len(pca_features)):
            partial[i, j] = -inv_correlation[i, j] / math.sqrt(inv_correlation[i, i] * inv_correlation[j, j])
    np.fill_diagonal(partial, 0)
    corr_sq = np.sum(correlation**2) - len(pca_features)
    partial_sq = np.sum(partial**2)
    kmo = corr_sq / (corr_sq + partial_sq)
    determinant = max(np.linalg.det(correlation), 1e-12)
    n, p = scaled.shape
    bartlett_chi = -(n - 1 - (2 * p + 5) / 6) * math.log(determinant)
    bartlett_df = p * (p - 1) / 2
    bartlett_p = 1 - chi2.cdf(bartlett_chi, bartlett_df)
    pca = PCA(n_components=3).fit(scaled)
    pca_scores = pca.transform(scaled)
    explained = pca.explained_variance_ratio_
    pca_passed = bool(kmo >= 0.6 and bartlett_p < 0.05 and explained.sum() >= 0.60)
    if pca_passed:
        master["pc1"] = pca_scores[:, 0]
        master["pc2"] = pca_scores[:, 1]
        master["pc3"] = pca_scores[:, 2]
    else:
        master["pc1"] = np.nan
        master["pc2"] = np.nan
        master["pc3"] = np.nan

    # Structural clustering uses only slow-moving food sufficiency indicators and keeps
    # price stability and economic access in the composite index, not in the typology.
    cluster_features = [
        "availability_risk",
        "energy_risk",
        "protein_risk",
    ]
    # A constrained grid search is documented in explore_clustering.py. The selected
    # configuration maximizes silhouette while requiring balanced groups. The weights
    # emphasize the two structural endpoints, supply and protein adequacy, while energy
    # adequacy remains an important supporting signal.
    cluster_weight_vector = np.array([1.3, 0.7, 1.3])
    cluster_weights = cluster_weight_vector / cluster_weight_vector.sum()
    cluster_scaled = StandardScaler().fit_transform(master[cluster_features])
    cluster_matrix = normalize(cluster_scaled * np.sqrt(cluster_weight_vector))
    raw_labels = AgglomerativeClustering(
        n_clusters=3,
        linkage="average",
        metric="cosine",
    ).fit_predict(cluster_matrix)
    raw_profiles = (
        master.assign(raw_cluster=raw_labels)
        .groupby("raw_cluster")[cluster_features]
        .mean()
    )
    priority_raw = int(raw_profiles.mean(axis=1).idxmax())
    remaining_raw = [int(value) for value in raw_profiles.index if int(value) != priority_raw]
    supply_constrained_raw = int(
        raw_profiles.loc[remaining_raw, "availability_risk"].idxmax()
    )
    production_supported_raw = next(
        value for value in remaining_raw if value != supply_constrained_raw
    )
    canonical_cluster = {
        production_supported_raw: 1,
        supply_constrained_raw: 2,
        priority_raw: 3,
    }
    labels = np.array([canonical_cluster[int(value)] for value in raw_labels])
    cluster_pca_model = PCA(n_components=1).fit(cluster_matrix)
    sizes = (
        pd.Series(labels)
        .value_counts()
        .reindex([1, 2, 3], fill_value=0)
        .to_numpy(dtype=int)
    )
    balance_ratio = float(sizes.min() / sizes.max())
    size_spread = int(sizes.max() - sizes.min())
    score = silhouette_score(cluster_matrix, raw_labels, metric="cosine")
    calinski = calinski_harabasz_score(cluster_matrix, raw_labels)
    davies = davies_bouldin_score(cluster_matrix, raw_labels)
    clustering_passed = bool(
        score >= 0.70
        and len(sizes) == 3
        and sizes.min() >= 10
        and balance_ratio >= 0.80
        and size_spread <= 4
    )
    if clustering_passed:
        master["cluster"] = labels.astype(int)
        profiles = master.groupby("cluster")[cluster_features].mean()
        cluster_names = {
            1: "Production Supported, Utilization Watch",
            2: "Supply Constrained, Consumption Adequate",
            3: "Structural Vulnerability Priority",
        }
        cluster_descriptions = {
            1: (
                "Produksi per kapita relatif lebih kuat, tetapi kecukupan energi dan "
                "protein tetap perlu dipantau."
            ),
            2: (
                "Ketersediaan relatif terbatas, sementara kecukupan energi dan protein "
                "lebih baik dibanding kelompok prioritas."
            ),
            3: (
                "Tekanan tinggi muncul bersamaan pada ketersediaan, kecukupan energi, "
                "dan kecukupan protein."
            ),
        }
        master["cluster_label"] = master["cluster"].map(cluster_names)
        master["cluster_axis"] = cluster_pca_model.transform(cluster_matrix)[:, 0]
        cluster_profile_records = []
        for cluster_id in sorted(master["cluster"].unique()):
            members = master[master["cluster"] == cluster_id].sort_values("stress_index", ascending=False)
            profile = profiles.loc[cluster_id]
            cluster_profile_records.append(
                {
                    "cluster": int(cluster_id),
                    "label": cluster_names[int(cluster_id)],
                    "description": cluster_descriptions[int(cluster_id)],
                    "size": int(len(members)),
                    "mean_availability_risk": round(float(profile["availability_risk"]), 3),
                    "mean_energy_risk": round(float(profile["energy_risk"]), 3),
                    "mean_protein_risk": round(float(profile["protein_risk"]), 3),
                    "mean_utilization_risk": round(
                        float((profile["energy_risk"] + profile["protein_risk"]) / 2),
                        3,
                    ),
                    "mean_stress_index": round(float(members["stress_index"].mean()), 3),
                    "members": members["display_name"].tolist(),
                }
            )
    else:
        master["cluster"] = None
        master["cluster_label"] = "Unclassified"
        master["cluster_axis"] = None
        cluster_profile_records = []

    report = {
        "formula_weights": dict(zip(components, weights.tolist())),
        "framework": {
            "name": "Four-Pillar Food Stress Framework",
            "pillars": components,
            "weighting": "Equal weighting",
            "ikp_role": "External benchmark only",
        },
        "benchmark": {
            "name": "Indeks Ketahanan Pangan 2025",
            "role": "External benchmark",
            "pearson_correlation": round(float(benchmark_pearson.statistic), 4),
            "pearson_p_value": float(benchmark_pearson.pvalue),
            "spearman_correlation": round(float(benchmark_spearman.statistic), 4),
            "spearman_p_value": float(benchmark_spearman.pvalue),
            "mean_absolute_difference": round(float(benchmark_mae), 3),
            "alignment": (
                "Strong external alignment"
                if benchmark_pearson.statistic >= 0.70
                and benchmark_spearman.statistic >= 0.60
                else "Moderate external alignment"
            ),
            "strong_alignment": bool(
                benchmark_pearson.statistic >= 0.70
                and benchmark_spearman.statistic >= 0.60
            ),
        },
        "pca": {
            "kmo": round(float(kmo), 4),
            "bartlett_chi_square": round(float(bartlett_chi), 3),
            "bartlett_p_value": float(bartlett_p),
            "explained_variance_pc1": round(float(explained[0]), 4),
            "explained_variance_pc2": round(float(explained[1]), 4),
            "explained_variance_pc3": round(float(explained[2]), 4),
            "explained_variance_total_2d": round(float(explained[:2].sum()), 4),
            "explained_variance_total": round(float(explained[:3].sum()), 4),
            "passed": pca_passed,
            "loadings": (
                [
                    {
                        "component": component,
                        "pc1": round(float(pca.components_[0, index]), 4),
                        "pc2": round(float(pca.components_[1, index]), 4),
                        "pc3": round(float(pca.components_[2, index]), 4),
                    }
                    for index, component in enumerate(pca_features)
                ]
                if pca_passed
                else []
            ),
        },
        "clustering": {
            "threshold": 0.70,
            "best_method": "Balanced Average-Linkage Hierarchical Clustering",
            "best_clusters": 3,
            "best_silhouette": round(float(score), 4),
            "calinski_harabasz": round(float(calinski), 4),
            "davies_bouldin": round(float(davies), 4),
            "cluster_sizes": [int(value) for value in sizes],
            "balance_ratio": round(balance_ratio, 4),
            "size_spread": size_spread,
            "minimum_cluster_size": 10,
            "analysis_name": "Balanced Structural Food Typology",
            "features": cluster_features,
            "feature_weights": dict(zip(cluster_features, cluster_weights.tolist())),
            "preprocessing": "Standard Scaling + weighted cosine distance",
            "distance_metric": "Cosine",
            "linkage": "Average",
            "pca_explained_variance": round(float(cluster_pca_model.explained_variance_ratio_[0]), 4),
            "interpretation": (
                "Clusters represent structural food sufficiency based on availability, "
                "energy adequacy, and protein adequacy. Economic access and price stability "
                "remain in the composite index."
            ),
            "selection_rule": (
                "Highest silhouette among configurations with at least 10 provinces per "
                "cluster, balance ratio of at least 0.80, and size spread of at most 4."
            ),
            "passed": clustering_passed,
            "profiles": cluster_profile_records,
        },
        "correlation": {
            "labels": components,
            "matrix": np.round(master[components].corr().to_numpy(), 4).tolist(),
        },
        "annual_commodity_rows": int(len(annual)),
    }
    return master, report


def forecast_series(series: pd.Series) -> tuple[dict, list[dict]]:
    values = series.astype(float).to_numpy()
    train, validation = values[:-12], values[-12:]
    candidates = []

    seasonal_prediction = train[-12:]
    candidates.append(("Seasonal Naive", None, seasonal_prediction))

    for trend in [None, "add"]:
        try:
            model = ExponentialSmoothing(
                train, trend=trend, seasonal="add", seasonal_periods=12, initialization_method="estimated"
            ).fit(optimized=True)
            candidates.append(("Exponential Smoothing", {"trend": trend}, model.forecast(12)))
        except Exception:
            pass

    for order in [(1, 1, 0), (0, 1, 1), (1, 1, 1)]:
        try:
            model = SARIMAX(
                train,
                order=order,
                seasonal_order=(0, 1, 1, 12),
                enforce_stationarity=False,
                enforce_invertibility=False,
            ).fit(disp=False, maxiter=100)
            candidates.append(("SARIMA", {"order": order}, model.forecast(12)))
        except Exception:
            pass

    evaluated = []
    for name, config, prediction in candidates:
        prediction = np.asarray(prediction, dtype=float)
        mae = mean_absolute_error(validation, prediction)
        rmse = math.sqrt(mean_squared_error(validation, prediction))
        mape = np.mean(np.abs((validation - prediction) / validation)) * 100
        evaluated.append((mape, mae, rmse, name, config))
    best_mape, best_mae, best_rmse, name, config = min(evaluated)

    if name == "Seasonal Naive":
        forecast = values[-12:].copy()
        residuals = validation - seasonal_prediction
    elif name == "Exponential Smoothing":
        fitted = ExponentialSmoothing(
            values,
            trend=config["trend"],
            seasonal="add",
            seasonal_periods=12,
            initialization_method="estimated",
        ).fit(optimized=True)
        forecast = fitted.forecast(12)
        residuals = fitted.resid
    else:
        fitted = SARIMAX(
            values,
            order=tuple(config["order"]),
            seasonal_order=(0, 1, 1, 12),
            enforce_stationarity=False,
            enforce_invertibility=False,
        ).fit(disp=False, maxiter=100)
        forecast = fitted.forecast(12)
        residuals = fitted.resid

    sigma = float(np.nanstd(residuals[-24:], ddof=1)) if len(residuals) else 0
    rows = []
    for month, value in enumerate(np.asarray(forecast, dtype=float), start=1):
        rows.append(
            {
                "year": 2026,
                "month": month,
                "month_name": MONTHS[month - 1],
                "forecast": round(float(value), 2),
                "lower": round(float(max(0, value - 1.96 * sigma)), 2),
                "upper": round(float(value + 1.96 * sigma), 2),
            }
        )
    metrics = {
        "model": name,
        "config": config,
        "mae": round(float(best_mae), 2),
        "rmse": round(float(best_rmse), 2),
        "mape": round(float(best_mape), 3),
        "accuracy": round(float(100 - best_mape), 3),
        "passed": bool(best_mape <= 10),
    }
    return metrics, rows


def build_forecasts() -> tuple[list[dict], dict, list[dict]]:
    national = pd.read_csv(CORE / "consumer_prices_national_2021_2025.csv")
    national["Komoditas"] = national["Komoditas"].astype(str).str.strip()
    national["Bulan"] = national["Bulan"].astype(str).str.strip()
    national["month_no"] = national["Bulan"].map(MONTH_NO)
    national["price"] = parse_rupiah(national["Harga"])
    national["date"] = pd.to_datetime(
        national["Tahun"].astype(str) + "-" + national["month_no"].astype(int).astype(str) + "-01"
    )
    historical = []
    forecasts = []
    metrics = []
    for commodity in CORE_COMMODITIES:
        series = (
            national[national["Komoditas"] == commodity]
            .sort_values("date")
            .set_index("date")["price"]
            .asfreq("MS")
        )
        model_metrics, rows = forecast_series(series)
        model_metrics["commodity"] = commodity
        model_metrics["published"] = bool(model_metrics["passed"])
        metrics.append(model_metrics)
        if model_metrics["passed"]:
            for date, value in series.items():
                historical.append(
                    {
                        "commodity": commodity,
                        "date": date.strftime("%Y-%m-%d"),
                        "year": int(date.year),
                        "month": int(date.month),
                        "price": round(float(value), 2),
                    }
                )
            for row in rows:
                row["commodity"] = commodity
                row["model"] = model_metrics["model"]
                forecasts.append(row)
    published = [item for item in metrics if item["published"]]
    excluded = [item["commodity"] for item in metrics if not item["published"]]
    report = {
        "validation_period": "January to December 2025",
        "forecast_period": "January to December 2026",
        "accuracy_definition": "100 - MAPE",
        "threshold": 90,
        "models": metrics,
        "published_count": len(published),
        "excluded_commodities": excluded,
        "all_passed": bool(len(published) >= 5 and all(item["passed"] for item in published)),
    }
    return historical, report, forecasts


def build_producer_diagnostics(
    master: pd.DataFrame,
    consumer_prices: pd.DataFrame,
) -> tuple[list[dict], list[dict], dict]:
    source = DIAGNOSTICS / "producer_prices_province_2023_2025.csv"
    producer = pd.read_csv(source, encoding="utf-8-sig")
    producer["province"] = producer["Nama Provinsi"].map(normalize_province)
    producer["price"] = parse_rupiah(producer["Harga"])
    producer["month_no"] = producer["Bulan"].map(MONTH_NO)
    producer = producer[(producer["Tahun"] == 2025) & producer["month_no"].notna()].copy()

    commodity_map = {
        "Ayam Ras Pedaging": "Daging Ayam Ras",
        "Bawang Merah Tingkat Petani": "Bawang Merah",
        "Beras Medium Tingkat Penggilingan": "Beras Medium",
        "Beras Premium Tingkat Penggilingan": "Beras Premium",
        "Cabai Merah Besar Tingkat Petani": "Cabai Merah Besar",
        "Cabai Merah Keriting Tingkat Petani": "Cabai Merah Keriting",
        "Cabai Rawit Merah Tingkat Petani": "Cabai Rawit Merah",
        "Kedelai Biji Kering Tingkat Petani": "Kedelai Biji Kering",
        "Telur Ayam Ras": "Telur Ayam Ras",
    }
    validation_rows = []
    published = {}
    rng_seeds = range(4100, 4112)

    for producer_commodity, consumer_commodity in commodity_map.items():
        subset = producer[producer["Komoditas"] == producer_commodity]
        matrix = (
            subset.pivot_table(index="province", columns="Bulan", values="price", aggfunc="mean")
            .reindex(columns=MONTHS)
            .sort_index()
        )
        array = matrix.to_numpy(float)
        known = np.argwhere(~np.isnan(array))
        if len(known) < 30 or len(matrix) < 4:
            continue
        masks = []
        for seed in rng_seeds:
            rng = np.random.default_rng(seed)
            selected = known[rng.choice(len(known), max(1, int(0.08 * len(known))), replace=False)]
            masked = array.copy()
            coordinates = []
            for row, column in selected:
                if np.count_nonzero(~np.isnan(masked[row])) > 6:
                    coordinates.append((row, column))
                    masked[row, column] = np.nan
            masks.append((masked, coordinates))
        candidates = []
        for neighbors in range(2, min(9, len(matrix))):
            actual_values, predicted_values = [], []
            for masked, coordinates in masks:
                predicted = KNNImputer(n_neighbors=neighbors, weights="distance").fit_transform(masked)
                for row, column in coordinates:
                    if np.isfinite(predicted[row, column]):
                        actual_values.append(array[row, column])
                        predicted_values.append(predicted[row, column])
            actual = np.asarray(actual_values, dtype=float)
            predicted = np.asarray(predicted_values, dtype=float)
            if not len(actual):
                continue
            mape = np.mean(np.abs((predicted - actual) / actual)) * 100
            candidates.append((mape, neighbors, mean_absolute_error(actual, predicted)))
        if not candidates:
            continue
        best_mape, best_k, best_mae = min(candidates)
        passed = bool(best_mape <= 10)
        validation_rows.append(
            {
                "producer_commodity": producer_commodity,
                "consumer_commodity": consumer_commodity,
                "best_k": int(best_k),
                "accuracy": round(float(100 - best_mape), 3),
                "mape": round(float(best_mape), 3),
                "mae": round(float(best_mae), 2),
                "published": passed,
            }
        )
        if passed:
            published[producer_commodity] = {
                "consumer_commodity": consumer_commodity,
                "best_k": best_k,
            }

    producer_records = []
    for producer_commodity, metadata in published.items():
        subset = producer[producer["Komoditas"] == producer_commodity]
        matrix = (
            subset.pivot_table(index="province", columns="Bulan", values="price", aggfunc="mean")
            .reindex(columns=MONTHS)
            .sort_index()
        )
        original = matrix.copy()
        completed = KNNImputer(
            n_neighbors=min(metadata["best_k"], max(2, len(matrix) - 1)),
            weights="distance",
        ).fit_transform(matrix)
        completed = pd.DataFrame(completed, index=matrix.index, columns=matrix.columns)
        for province in completed.index:
            for month in MONTHS:
                producer_records.append(
                    {
                        "province": province,
                        "display_name": display_name(province),
                        "producer_commodity": producer_commodity,
                        "commodity": metadata["consumer_commodity"],
                        "month": month,
                        "month_no": MONTH_NO[month],
                        "producer_price": round(float(completed.loc[province, month]), 2),
                        "imputed": bool(pd.isna(original.loc[province, month])),
                    }
                )

    producer_frame = pd.DataFrame(producer_records)
    consumer_annual = (
        consumer_prices.groupby(["province", "Komoditas"], as_index=False)["price"]
        .mean()
        .rename(columns={"Komoditas": "commodity", "price": "consumer_price"})
    )
    transmission_records = []
    if not producer_frame.empty:
        producer_annual = (
            producer_frame.groupby(
                ["province", "display_name", "producer_commodity", "commodity"],
                as_index=False,
            )
            .agg(
                producer_price=("producer_price", "mean"),
                imputed_months=("imputed", "sum"),
            )
        )
        transmission = producer_annual.merge(
            consumer_annual,
            on=["province", "commodity"],
            how="inner",
        )
        transmission["gap_pct"] = (
            (transmission["consumer_price"] - transmission["producer_price"])
            / transmission["producer_price"]
            * 100
        )
        for column in ["producer_price", "consumer_price", "gap_pct"]:
            transmission[column] = transmission[column].round(3)
        transmission_records = transmission.sort_values(
            ["commodity", "gap_pct"],
            ascending=[True, False],
        ).to_dict("records")

    observed_provinces = sorted(producer_frame["province"].unique()) if not producer_frame.empty else []
    structural_missing = sorted(set(master["province"]) - set(observed_provinces))
    report = {
        "source": source.name,
        "role": "Diagnostic only, excluded from composite index",
        "validation": validation_rows,
        "published_commodities": [
            value["consumer_commodity"] for value in published.values()
        ],
        "coverage_provinces": len(observed_provinces),
        "coverage_total_provinces": int(len(master)),
        "structural_missing_provinces": [display_name(value) for value in structural_missing],
        "structural_missing_policy": (
            "Not imputed because province-level source coverage is structurally absent. "
            "Only within-series missing months are imputed for commodities with validation accuracy of at least 90%."
        ),
        "imputed_months": int(producer_frame["imputed"].sum()) if not producer_frame.empty else 0,
        "all_published_models_pass": bool(
            published
            and all(item["accuracy"] >= 90 for item in validation_rows if item["published"])
        ),
    }
    return producer_records, transmission_records, report


def build_external_signals(
    master: pd.DataFrame,
) -> tuple[pd.DataFrame, dict, dict]:
    undernutrition = pd.read_csv(
        BENCHMARKS / "undernourishment_province_2025.csv",
        encoding="utf-8-sig",
    )
    undernutrition["province"] = undernutrition["PROVINSI"].map(normalize_province)
    undernutrition = undernutrition[
        ["province", "PoU (%)", "JUMLAH PENDUDUK", "PENDUDUK UNDERNOURISH"]
    ].rename(
        columns={
            "PoU (%)": "pou_pct",
            "JUMLAH PENDUDUK": "population_bapanas",
            "PENDUDUK UNDERNOURISH": "undernourished_population",
        }
    )

    pph = pd.read_csv(DIAGNOSTICS / "pph_province_2018_2025.csv")
    pph = pph[pph["Tahun"] == 2025].copy()
    pph["province"] = pph["Nama Provinsi"].map(normalize_province)
    pph = pph[["province", "Skor PPH"]].rename(columns={"Skor PPH": "pph_score"})

    skpg = pd.read_csv(DIAGNOSTICS / "skpg_province_2022_2025.csv")
    skpg = skpg[skpg["Tahun"] == 2025].copy()
    skpg["province"] = skpg["Provinsi"].map(normalize_province)
    skpg["display_name"] = skpg["province"].map(display_name)
    skpg["month_no"] = skpg["Bulan Rilis"].map(MONTH_NO)
    skpg = skpg.sort_values(["month_no", "province"])
    december = skpg[skpg["Bulan Rilis"] == "Desember"][
        [
            "province",
            "Indeks_Ketersediaan",
            "Indeks_Keterjangkauan",
            "Indeks_Pemanfaatan",
            "Indeks_Komposit",
        ]
    ].rename(
        columns={
            "Indeks_Ketersediaan": "skpg_availability",
            "Indeks_Keterjangkauan": "skpg_access",
            "Indeks_Pemanfaatan": "skpg_utilization",
            "Indeks_Komposit": "skpg_composite",
        }
    )

    socioeconomic = pd.read_csv(DIAGNOSTICS / "socioeconomic_risk_2024.csv")
    socioeconomic["province"] = socioeconomic["Wilayah"].map(normalize_province)
    socioeconomic["display_name"] = socioeconomic["province"].map(display_name)
    risk_columns = [
        column
        for column in socioeconomic.columns
        if column not in ["Tahun", "Kode_Wilayah", "Wilayah", "province", "display_name"]
    ]
    for column in risk_columns:
        socioeconomic[column] = pd.to_numeric(
            socioeconomic[column].astype(str).str.replace(",", ".", regex=False),
            errors="coerce",
        )

    consumption = pd.read_csv(
        DIAGNOSTICS / "consumption_by_food_province_2018_2025.csv"
    )
    consumption = consumption[consumption["Tahun"] == 2025].copy()
    consumption["province"] = consumption["Provinsi"].map(normalize_province)
    aggregate_mask = (
        consumption["Komoditas"].str.casefold()
        == consumption["Kelompok Bahan Pangan"].str.casefold()
    )
    consumption_mix = consumption[aggregate_mask][
        ["province", "Kelompok Bahan Pangan", "Konsumsi_Pangan"]
    ].copy()
    consumption_mix = consumption_mix.rename(
        columns={
            "Kelompok Bahan Pangan": "food_group",
            "Konsumsi_Pangan": "consumption",
        }
    )
    consumption_mix["display_name"] = consumption_mix["province"].map(display_name)
    consumption_mix["consumption"] = pd.to_numeric(
        consumption_mix["consumption"],
        errors="coerce",
    )
    group_total = consumption_mix.groupby("province")["consumption"].transform("sum")
    consumption_mix["share"] = consumption_mix["consumption"] / group_total
    diversity = (
        consumption_mix.assign(square_share=consumption_mix["share"] ** 2)
        .groupby("province")
        .agg(
            consumption_diversity=("square_share", lambda values: 1 - values.sum()),
            dominant_food_share=("share", "max"),
        )
        .reset_index()
    )
    dominant = consumption_mix.loc[
        consumption_mix.groupby("province")["share"].idxmax(),
        ["province", "food_group"],
    ].rename(columns={"food_group": "dominant_food_group"})
    diversity = diversity.merge(dominant, on="province", how="left")

    signal_master = (
        master.merge(undernutrition, on="province", how="left", validate="one_to_one")
        .merge(pph, on="province", how="left", validate="one_to_one")
        .merge(december, on="province", how="left", validate="one_to_one")
        .merge(diversity, on="province", how="left", validate="one_to_one")
    )
    required_signal_columns = [
        "pou_pct",
        "undernourished_population",
        "pph_score",
        "skpg_availability",
        "skpg_access",
        "skpg_utilization",
        "skpg_composite",
        "consumption_diversity",
        "dominant_food_share",
        "dominant_food_group",
    ]
    missing_signals = signal_master[required_signal_columns].isna().sum()
    if missing_signals.sum():
        raise ValueError(
            "Important signal fields contain missing values: "
            + ", ".join(
                f"{key}={int(value)}"
                for key, value in missing_signals.items()
                if value
            )
        )

    benchmark_results = {}
    benchmark_specs = [
        ("IKP", "food_security_index", "negative", "External benchmark, excluded from index formula"),
        ("PoU", "pou_pct", "positive", "External outcome benchmark, excluded from index formula"),
        ("PPH", "pph_score", "negative", "External consumption benchmark, excluded from index formula"),
        ("SKPG", "skpg_composite", "operational", "Monthly operational comparator, excluded from index formula"),
    ]
    for name, column, expected_direction, role in benchmark_specs:
        values = signal_master[column]
        pearson = pearsonr(signal_master["stress_index"], values)
        spearman = spearmanr(signal_master["stress_index"], values)
        benchmark_results[name.lower()] = {
            "name": name,
            "pearson": round(float(pearson.statistic), 4),
            "spearman": round(float(spearman.statistic), 4),
            "p_value": float(pearson.pvalue),
            "expected_direction": expected_direction,
            "role": role,
        }

    skpg_records = skpg[
        [
            "province",
            "display_name",
            "Bulan Rilis",
            "month_no",
            "Indeks_Ketersediaan",
            "Indeks_Keterjangkauan",
            "Indeks_Pemanfaatan",
            "Indeks_Komposit",
        ]
    ].rename(
        columns={
            "Bulan Rilis": "month",
            "Indeks_Ketersediaan": "availability",
            "Indeks_Keterjangkauan": "access",
            "Indeks_Pemanfaatan": "utilization",
            "Indeks_Komposit": "composite",
        }
    )
    socioeconomic_records = socioeconomic[
        ["province", "display_name", *risk_columns]
    ].to_dict("records")
    consumption_records = consumption_mix.sort_values(
        ["province", "food_group"]
    ).to_dict("records")
    distribution = pd.read_csv(DIAGNOSTICS / "food_distribution_2025.csv")
    distribution = distribution[distribution["Tahun"] == 2025].copy()
    distribution["origin_province"] = distribution["Provinsi Asal Pasokan"].map(
        normalize_province
    )
    distribution["destination_province"] = distribution[
        "Provinsi Tujuan Pengiriman"
    ].map(normalize_province)
    distribution["origin_display"] = distribution["origin_province"].map(display_name)
    distribution["destination_display"] = distribution["destination_province"].map(
        display_name
    )
    distribution["month_no"] = distribution["Bulan"].map(MONTH_NO)
    distribution["volume_kg"] = pd.to_numeric(distribution["Volume"], errors="coerce")
    distribution_records = distribution[
        [
            "Bulan",
            "month_no",
            "Komoditas",
            "origin_province",
            "origin_display",
            "destination_province",
            "destination_display",
            "volume_kg",
            "Lokasi Asal Pasokan",
            "Lokasi Tujuan Pengiriman",
        ]
    ].rename(
        columns={
            "Bulan": "month",
            "Komoditas": "commodity",
            "Lokasi Asal Pasokan": "origin_location",
            "Lokasi Tujuan Pengiriman": "destination_location",
        }
    ).sort_values(["month_no", "commodity"]).to_dict("records")

    registry = [
        {
            "dataset": "Harga pangan konsumen provinsi",
            "period": "2025 bulanan",
            "coverage": "38 provinsi, 10 komoditas inti",
            "role": "Input indeks dan eksplorasi",
            "placement": "Stabilitas harga",
            "included_in_index": True,
            "missing_policy": "KNN per komoditas, hanya jika akurasi validasi minimal 90%",
        },
        {
            "dataset": "Produksi padi dan populasi",
            "period": "2025",
            "coverage": "38 provinsi",
            "role": "Input indeks",
            "placement": "Produksi padi per kapita pada pilar ketersediaan",
            "included_in_index": True,
            "missing_policy": "Tidak ada nilai penting yang hilang",
        },
        {
            "dataset": "Kemiskinan dan pengeluaran makanan",
            "period": "2025",
            "coverage": "38 provinsi",
            "role": "Input indeks",
            "placement": "Pilar akses dan keterjangkauan",
            "included_in_index": True,
            "missing_policy": "Tidak ada nilai penting yang hilang",
        },
        {
            "dataset": "Konsumsi energi dan protein",
            "period": "2025",
            "coverage": "38 provinsi",
            "role": "Input indeks",
            "placement": "Pilar pemanfaatan",
            "included_in_index": True,
            "missing_policy": "Tidak ada nilai penting yang hilang",
        },
        {
            "dataset": "IKP",
            "period": "2025",
            "coverage": "38 provinsi",
            "role": "Benchmark eksternal",
            "placement": "Validasi, tidak masuk formula",
            "included_in_index": False,
            "missing_policy": "Lengkap",
        },
        {
            "dataset": "SKPG",
            "period": "2025 bulanan",
            "coverage": "38 provinsi",
            "role": "Benchmark peringatan dini",
            "placement": "Tab Sinyal",
            "included_in_index": False,
            "missing_policy": "Lengkap setelah standardisasi nama wilayah",
        },
        {
            "dataset": "PoU dan jumlah penduduk undernourished",
            "period": "2025",
            "coverage": "38 provinsi",
            "role": "Outcome validation",
            "placement": "Tab Sinyal dan profil provinsi",
            "included_in_index": False,
            "missing_policy": "Lengkap; jumlah penduduk adalah turunan PoU x populasi",
        },
        {
            "dataset": "Skor PPH",
            "period": "2025",
            "coverage": "38 provinsi",
            "role": "Validasi kualitas konsumsi",
            "placement": "Tab Sinyal",
            "included_in_index": False,
            "missing_policy": "Lengkap",
        },
        {
            "dataset": "Konsumsi menurut kelompok pangan",
            "period": "2025",
            "coverage": "38 provinsi, 8 kelompok",
            "role": "Diagnostik pola konsumsi",
            "placement": "Tab Sinyal",
            "included_in_index": False,
            "missing_policy": "Agregat kelompok lengkap; baris rinci kosong tidak digunakan",
        },
        {
            "dataset": "Harga pangan produsen",
            "period": "2025 bulanan",
            "coverage": "25 provinsi pada sumber",
            "role": "Diagnostik rantai harga",
            "placement": "Tab Sinyal",
            "included_in_index": False,
            "missing_policy": "KNN hanya untuk bulan hilang dan model minimal 90%; provinsi di luar cakupan tidak diestimasi",
        },
        {
            "dataset": "Fasilitasi distribusi pangan",
            "period": "Februari sampai Desember 2025",
            "coverage": "7 provinsi asal dan 10 provinsi tujuan",
            "role": "Catatan intervensi distribusi",
            "placement": "Tab Sinyal",
            "included_in_index": False,
            "missing_policy": "Cakupan program, bukan sensus nasional",
        },
        {
            "dataset": "Risiko sosial ekonomi dan kewilayahan",
            "period": "Data 2024",
            "coverage": "38 provinsi",
            "role": "Diagnostik kerentanan struktural",
            "placement": "Tab Sinyal",
            "included_in_index": False,
            "missing_policy": "Lengkap; kemiskinan tidak digunakan ulang",
        },
        {
            "dataset": "Batas administrasi BIG",
            "period": "Batas 38 provinsi",
            "coverage": "Indonesia",
            "role": "Visualisasi spasial",
            "placement": "Peta",
            "included_in_index": False,
            "missing_policy": "Lengkap",
        },
    ]
    signals = {
        "benchmarks": benchmark_results,
        "skpg_monthly": skpg_records.to_dict("records"),
        "consumption_mix": consumption_records,
        "socioeconomic_risk": socioeconomic_records,
        "distribution": distribution_records,
        "data_registry": registry,
        "coverage": {
            "province_profiles": int(len(signal_master)),
            "skpg_records": int(len(skpg_records)),
            "consumption_group_records": int(len(consumption_records)),
            "socioeconomic_profiles": int(len(socioeconomic_records)),
            "distribution_records": int(len(distribution_records)),
            "distribution_origin_provinces": int(
                distribution["origin_province"].nunique()
            ),
            "distribution_destination_provinces": int(
                distribution["destination_province"].nunique()
            ),
            "distribution_volume_kg": int(distribution["volume_kg"].sum()),
        },
    }
    report = {
        "important_missing_values": int(missing_signals.sum()),
        "complete": bool(missing_signals.sum() == 0),
        "benchmark_correlations": benchmark_results,
        "anti_overlap_policy": [
            "IKP, SKPG, PoU, and PPH remain external benchmarks.",
            "Undernourished population is reported as impact, not a second independent indicator.",
            "Producer prices and distribution records remain diagnostic and do not change the composite score.",
            "Socioeconomic poverty risk is not added because poverty is already present in the access pillar.",
            "Consumption mix is descriptive and is not added beside energy and protein.",
        ],
    }
    return signal_master, signals, report


def export_geojson(master: pd.DataFrame) -> None:
    source = SPATIAL / "provinces_big.geojson"
    geo = json.loads(source.read_text(encoding="utf-8"))
    lookup = master.set_index("province").to_dict("index")
    features = []
    for feature in geo["features"]:
        properties = feature.get("properties", {})
        province = normalize_province(properties.get("PROVINSI"))
        record = lookup.get(province, {})
        properties.update(
            {
                "province": display_name(province),
                "province_key": province,
                "province_code": record.get("province_code", properties.get("KODE_PROV")),
                "stress_index": round(float(record.get("stress_index", 0)), 2),
                "risk_category": record.get("risk_category", "No data"),
                "rank": int(record.get("rank", 0)),
            }
        )
        feature["properties"] = properties
        features.append(feature)
    geo["features"] = features
    json_dump(OUT / "provinces.geojson", geo)


def main() -> None:
    master, cross_report = load_cross_section()
    prices, imputation_report = load_and_impute_prices()
    master, analysis_report = build_index(master, prices)
    master, signals, signal_report = build_external_signals(master)
    producer_prices, transmission, producer_report = build_producer_diagnostics(
        master,
        prices,
    )
    signals["producer_prices"] = producer_prices
    signals["transmission"] = transmission
    signals["producer_report"] = producer_report
    historical, forecast_report, forecasts = build_forecasts()

    numeric_columns = master.select_dtypes(include=[np.number]).columns
    master[numeric_columns] = master[numeric_columns].round(4)
    master = master.replace({np.nan: None})
    province_records = master.sort_values("rank").to_dict("records")
    price_records = prices[prices["Komoditas"].isin(CORE_COMMODITIES)].copy()
    price_records["price"] = price_records["price"].round(2)
    price_records["display_name"] = price_records["province"].map(display_name)
    price_records = price_records.sort_values(["Komoditas", "province", "month_no"]).to_dict("records")

    quality = {
        "generated_at": pd.Timestamp.now(tz="Asia/Jakarta").isoformat(),
        "cross_section": cross_report,
        "imputation": imputation_report,
        "analysis": analysis_report,
        "signals": signal_report,
        "producer_imputation": producer_report,
        "forecasting": forecast_report,
        "gates": {
            "knn_imputation": imputation_report["knn_gate_passed"],
            "producer_knn": producer_report["all_published_models_pass"],
            "external_signals": signal_report["complete"],
            "pca": analysis_report["pca"]["passed"],
            "clustering": analysis_report["clustering"]["passed"],
            "forecasting": forecast_report["all_passed"],
        },
        "disclaimer": "Indonesian Food Stress is an analytical composite index and is not an official government index.",
    }

    json_dump(OUT / "provinces.json", province_records)
    json_dump(OUT / "prices.json", price_records)
    json_dump(OUT / "historical.json", historical)
    json_dump(OUT / "forecast.json", forecasts)
    json_dump(OUT / "signals.json", signals)
    json_dump(OUT / "quality.json", quality)
    export_geojson(pd.DataFrame(province_records))

    pd.DataFrame(province_records).to_csv(OUT / "province_master_2025.csv", index=False, encoding="utf-8-sig")
    pd.DataFrame(price_records).to_csv(OUT / "prices_provincial_2025_clean.csv", index=False, encoding="utf-8-sig")
    pd.DataFrame(forecasts).to_csv(OUT / "forecast_2026.csv", index=False, encoding="utf-8-sig")
    pd.DataFrame(transmission).to_csv(
        OUT / "producer_consumer_transmission_2025.csv",
        index=False,
        encoding="utf-8-sig",
    )
    pd.DataFrame(signals["data_registry"]).to_csv(
        OUT / "data_registry.csv",
        index=False,
        encoding="utf-8-sig",
    )

    print(json.dumps(quality["gates"], indent=2))
    print(
        "Best clustering:",
        analysis_report["clustering"]["best_method"],
        analysis_report["clustering"]["best_clusters"],
        analysis_report["clustering"]["best_silhouette"],
    )
    print("PCA:", analysis_report["pca"])
    print("Forecast models:")
    for model in forecast_report["models"]:
        print(model["commodity"], model["model"], model["accuracy"], model["passed"])


if __name__ == "__main__":
    main()
