import { useEffect, useMemo, useRef, useState } from "react";
import ReactECharts from "echarts-for-react";
import "echarts-gl";
import { motion, AnimatePresence } from "framer-motion";
import { toPng } from "html-to-image";
import { DataRegistry, SignalsSection } from "./SignalsSection";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Download,
  Expand,
  FileText,
  FlaskConical,
  Gauge,
  Globe2,
  Layers3,
  Leaf,
  Menu,
  Presentation,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

const palette = {
  ink: "#303841",
  teal: "#76ABAE",
  orange: "#FF5722",
  paper: "#F5F5F5",
};

const riskColor = {
  "Low Stress": "#76ABAE",
  "Moderate Stress": "#F2C14E",
  "High Stress": "#FF8A5B",
  "Very High Stress": "#FF5722",
};

const riskStrata = [
  { label: "Low Stress", short: "Low", range: "0 hingga <25", min: 0, max: 25, color: "#76ABAE" },
  { label: "Moderate Stress", short: "Moderate", range: "25 hingga <50", min: 25, max: 50, color: "#F2C14E" },
  { label: "High Stress", short: "High", range: "50 hingga <75", min: 50, max: 75, color: "#FF8A5B" },
  { label: "Very High Stress", short: "Very High", range: "75 hingga 100", min: 75, max: 101, color: "#FF5722" },
];

const getRiskStratum = (score) =>
  riskStrata.find((stratum) => score >= stratum.min && score < stratum.max) || riskStrata[0];

const pillarKeys = [
  "availability_risk",
  "access_risk",
  "utilization_risk",
  "stability_risk",
];

const componentLabels = {
  price_pressure: "Tekanan Harga",
  availability_risk: "Ketersediaan",
  access_risk: "Akses dan Keterjangkauan",
  utilization_risk: "Pemanfaatan",
  stability_risk: "Stabilitas Harga",
  socioeconomic_vulnerability: "Kerentanan Sosial",
  affordability_burden: "Beban Keterjangkauan",
  energy_risk: "Kecukupan Energi",
  protein_risk: "Kecukupan Protein",
};

const componentSources = {
  availability_risk: "Produksi padi per kapita • BPS",
  access_risk: "Kemiskinan dan pengeluaran makanan • BPS",
  utilization_risk: "Konsumsi energi dan protein • BPS",
  stability_risk: "Tingkat dan volatilitas harga • Badan Pangan Nasional",
};

const getClusterColor = (label) => ({
  "Production Supported, Utilization Watch": "#76ABAE",
  "Supply Constrained, Consumption Adequate": "#F2C14E",
  "Structural Vulnerability Priority": "#FF5722",
}[label] || "#76ABAE");

const formatNumber = (value, digits = 1) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: digits }).format(value ?? 0);
const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);

const chartBase = {
  backgroundColor: "transparent",
  textStyle: { color: "#303841", fontFamily: "DM Sans, system-ui, sans-serif" },
  animationDuration: 700,
  animationEasing: "cubicOut",
  grid: { left: 45, right: 20, top: 45, bottom: 45, containLabel: true },
  tooltip: {
    trigger: "axis",
    backgroundColor: "rgba(48,56,65,.94)",
    borderWidth: 0,
    textStyle: { color: "#fff" },
  },
};

function useDashboardData() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    Promise.all([
      fetch("/data/provinces.json").then((response) => response.json()),
      fetch("/data/prices.json").then((response) => response.json()),
      fetch("/data/historical.json").then((response) => response.json()),
      fetch("/data/forecast.json").then((response) => response.json()),
      fetch("/data/quality.json").then((response) => response.json()),
      fetch("/data/signals.json").then((response) => response.json()),
      fetch("/data/provinces.geojson").then((response) => response.json()),
    ])
      .then(([provinces, prices, historical, forecast, quality, signals, geo]) =>
        setData({ provinces, prices, historical, forecast, quality, signals, geo }),
      )
      .catch(setError);
  }, []);
  return { data, error };
}

function SectionTitle({ eyebrow, title, description, action }) {
  return (
    <div className="section-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, detail, accent = "teal" }) {
  return (
    <motion.article
      className={`metric-card accent-${accent}`}
      whileHover={{ y: -5, scale: 1.01 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
    >
      <div className="metric-icon"><Icon size={19} /></div>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </motion.article>
  );
}

function StatusPill({ children }) {
  return <span className="status-pill metric">{children}</span>;
}

function pathFromGeometry(geometry) {
  const project = ([lon, lat]) => [
    ((lon - 94.2) / (141.7 - 94.2)) * 1000,
    ((6.6 - lat) / (6.6 - -11.4)) * 430,
  ];
  const ringPath = (ring) =>
    ring
      .map((point, index) => {
        const [x, y] = project(point);
        return `${index ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(" ") + " Z";
  if (geometry.type === "Polygon") return geometry.coordinates.map(ringPath).join(" ");
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.flatMap((polygon) => polygon.map(ringPath)).join(" ");
  }
  return "";
}

function IndonesiaMap({ geo, provinces, selected, onSelect }) {
  const [hovered, setHovered] = useState(null);
  const lookup = useMemo(
    () => Object.fromEntries(provinces.map((province) => [province.province, province])),
    [provinces],
  );
  const hoveredData = hovered ? lookup[hovered] : null;
  return (
    <div className="map-stage">
      <div className="map-glow" />
      <svg
        viewBox="0 0 1000 430"
        className="indonesia-map"
        role="img"
        aria-label="Peta interaktif Indonesian Food Stress"
      >
        <g>
          {geo.features.map((feature) => {
            const key = feature.properties.province_key;
            const record = lookup[key];
            const active = selected?.province === key;
            return (
              <path
                key={key}
                d={pathFromGeometry(feature.geometry)}
                fill={record ? getRiskStratum(record.stress_index).color : "#B9C5C6"}
                className={`province-shape ${active ? "active" : ""}`}
                fillRule="evenodd"
                onMouseEnter={() => setHovered(key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => record && onSelect(record)}
                tabIndex={0}
                onKeyDown={(event) => event.key === "Enter" && record && onSelect(record)}
                aria-label={`${record?.display_name}: indeks ${formatNumber(record?.stress_index)}`}
              />
            );
          })}
        </g>
      </svg>
      <div className="map-legend">
        {riskStrata.map((stratum) => (
          <span key={stratum.label}><i style={{ background: stratum.color }} />{stratum.short} {stratum.range}</span>
        ))}
      </div>
      <AnimatePresence>
        {hoveredData && (
          <motion.div
            className="map-tooltip glass"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <small>Peringkat #{hoveredData.rank}</small>
            <strong>{hoveredData.display_name}</strong>
            <div><span>Stress Index</span><b>{formatNumber(hoveredData.stress_index)}</b></div>
            <div><span>IKP</span><b>{formatNumber(hoveredData.food_security_index)}</b></div>
            <div><span>Kemiskinan</span><b>{formatNumber(hoveredData.poverty_pct)}%</b></div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ProvincePanel({ province, onClose }) {
  if (!province) return null;
  const stratum = getRiskStratum(province.stress_index);
  const compactRadar = window.innerWidth <= 720;
  const componentEntries = pillarKeys.map((key) => ({
    key,
    label: componentLabels[key],
    value: province[key],
  }));
  const dominantKey = [...pillarKeys].sort((a, b) => province[b] - province[a])[0];
  const radar = {
    ...chartBase,
    tooltip: {
      show: true,
      trigger: "item",
      confine: true,
      backgroundColor: "rgba(30,38,44,.97)",
      borderWidth: 0,
      padding: 14,
      textStyle: { color: "#fff" },
      formatter: () => `
        <div style="min-width:230px">
          <b style="display:block;margin-bottom:9px">${province.display_name}</b>
          ${componentEntries.map((item) => `
            <div style="display:flex;justify-content:space-between;gap:18px;padding:3px 0">
              <span style="color:rgba(255,255,255,.68)">${item.label}</span>
              <strong>${formatNumber(item.value)}</strong>
            </div>`).join("")}
        </div>`,
    },
    radar: {
      indicator: componentEntries.map((item) => ({
        name: compactRadar
          ? item.label.replace(" dan ", " dan\n").replace("Stabilitas ", "Stabilitas\n")
          : item.label,
        max: 100,
      })),
      radius: compactRadar ? "45%" : "58%",
      splitNumber: 4,
      axisName: { color: "#303841", fontSize: compactRadar ? 11 : 12, fontWeight: 700 },
      splitArea: { areaStyle: { color: ["rgba(118,171,174,.04)", "rgba(118,171,174,.12)"] } },
      splitLine: { lineStyle: { color: "rgba(48,56,65,.12)" } },
      axisLine: { lineStyle: { color: "rgba(48,56,65,.12)" } },
    },
    series: [{
      type: "radar",
      data: [{
        value: componentEntries.map((item) => item.value),
        areaStyle: { color: "rgba(255,87,34,.26)" },
        lineStyle: { color: palette.orange, width: 2 },
        itemStyle: { color: palette.orange },
      }],
    }],
  };
  return (
    <motion.aside
      className="province-panel glass"
      onClick={(event) => event.stopPropagation()}
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 24, scale: 0.97 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
    >
      <button className="icon-button close-panel" onClick={onClose} aria-label="Tutup profil"><X /></button>
      <span className="eyebrow">Province Profile / Profil Provinsi</span>
      <h3>{province.display_name}</h3>
      <div className="province-score">
        <div><strong>{formatNumber(province.stress_index)}</strong><span>Stress Index • Peringkat #{province.rank}</span></div>
        <span className="risk-badge" style={{ "--risk": stratum.color }}>
          {stratum.label}
        </span>
      </div>
      <div className="province-profile-body">
        <div className="province-radar">
          <ReactECharts option={radar} style={{ height: 300 }} />
          <small>Arahkan kursor ke radar untuk rincian. Skala 0 sampai 100.</small>
        </div>
        <div className="component-values">
          <h4>Nilai komponen indeks</h4>
          {componentEntries.map((item) => (
            <div key={item.key}>
              <span>{item.label}</span><b>{formatNumber(item.value)}</b>
              <i><i style={{ width: `${item.value}%` }} /></i>
            </div>
          ))}
        </div>
      </div>
      <div className="profile-grid">
        <div><span>IKP sebagai benchmark</span><b>{formatNumber(province.food_security_index)}</b></div>
        <div><span>Produksi beras per kapita</span><b>{formatNumber(province.rice_production_per_capita_kg)} kg</b></div>
        <div><span>Kemiskinan</span><b>{formatNumber(province.poverty_pct)}%</b></div>
        <div><span>Pengeluaran makanan</span><b>{formatNumber(province.food_expenditure_share * 100)}%</b></div>
        <div><span>Konsumsi energi</span><b>{formatNumber(province.energy_kcal, 0)} kkal</b></div>
        <div><span>Konsumsi protein</span><b>{formatNumber(province.protein_gram)} g</b></div>
      </div>
      <div className="external-signal-strip">
        <div><span>PoU</span><b>{formatNumber(province.pou_pct)}%</b><small>Outcome konsumsi</small></div>
        <div><span>Skor PPH</span><b>{formatNumber(province.pph_score)}</b><small>Kualitas konsumsi</small></div>
        <div><span>SKPG Desember</span><b>{formatNumber(province.skpg_composite, 0)}</b><small>Peringatan bulanan</small></div>
        <div><span>Penduduk terdampak</span><b>{new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 }).format(province.undernourished_population)}</b><small>Turunan PoU</small></div>
      </div>
      <p className="auto-insight">
        {province.stress_index >= 50
          ? `${province.display_name} memerlukan perhatian lebih karena tekanan komposit berada di atas titik tengah indeks. Faktor dominannya adalah ${
              componentLabels[dominantKey].toLowerCase()
            }.`
          : `${province.display_name} menunjukkan tekanan relatif terkendali. Pemantauan tetap diperlukan pada komponen ${
              componentLabels[dominantKey].toLowerCase()
            }.`}
      </p>
    </motion.aside>
  );
}

function RankingChart({ provinces }) {
  const ranked = [...provinces].sort((a, b) => b.stress_index - a.stress_index);
  const groups = [
    ranked.slice(0, 13),
    ranked.slice(13, 26),
    ranked.slice(26),
  ];
  return (
    <div className="ranking-directory">
      <div className="ranking-summary">
        {riskStrata.map((stratum) => {
          const count = ranked.filter((province) => getRiskStratum(province.stress_index).label === stratum.label).length;
          return <span key={stratum.label}><i style={{ background: stratum.color }} /><b>{count}</b>{stratum.short}</span>;
        })}
      </div>
      <div className="ranking-columns">
        {groups.map((group, groupIndex) => (
          <section key={groupIndex}>
            <header><span>Peringkat {group[0].rank} sampai {group.at(-1).rank}</span><b>{group.length} provinsi</b></header>
            {group.map((province) => {
              const stratum = getRiskStratum(province.stress_index);
              return (
                <div key={province.province} className="ranking-row">
                  <b>#{province.rank}</b>
                  <span>{province.display_name}<small>C{province.cluster} · {province.cluster_label}</small></span>
                  <em style={{ "--strata": stratum.color }}><i />{stratum.short}</em>
                  <strong>{formatNumber(province.stress_index)}</strong>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

function CorrelationChart({ quality }) {
  const correlation = quality.analysis.correlation;
  const data = correlation.matrix.flatMap((row, y) => row.map((value, x) => [x, y, value]));
  const option = {
    ...chartBase,
    grid: { left: 175, right: 30, top: 18, bottom: 105 },
    xAxis: {
      type: "category",
      data: correlation.labels.map((label) => componentLabels[label]),
      axisLabel: { rotate: 35, color: "#303841", fontSize: 12 },
    },
    yAxis: {
      type: "category",
      data: correlation.labels.map((label) => componentLabels[label]),
      axisLabel: { color: "#303841", fontSize: 12 },
    },
    visualMap: {
      min: -1,
      max: 1,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 8,
      inRange: { color: ["#303841", "#F5F5F5", "#FF5722"] },
    },
    series: [{
      type: "heatmap",
      data,
      label: { show: true, formatter: ({ value }) => value[2].toFixed(2), fontSize: 12 },
      itemStyle: { borderColor: "rgba(255,255,255,.7)", borderWidth: 2, borderRadius: 3 },
    }],
  };
  return <ReactECharts option={option} style={{ height: 410 }} />;
}

function PcaChart({ provinces, quality }) {
  const [mode, setMode] = useState("3d");
  if (!quality.gates.pca) return null;
  const pca = quality.analysis.pca;
  const tooltip = {
    backgroundColor: "rgba(30,38,44,.96)",
    borderWidth: 0,
    textStyle: { color: "#fff" },
    confine: true,
    formatter: ({ data }) => (
      `<b>${data.name}</b><br/>${data.cluster}<br/>` +
      `PC1: ${data.value[0].toFixed(2)} · PC2: ${data.value[1].toFixed(2)}` +
      (data.value[2] !== undefined ? `<br/>PC3: ${data.value[2].toFixed(2)}` : "")
    ),
  };
  const points3d = provinces.map((province) => ({
    name: province.display_name,
    cluster: province.cluster_label,
    value: [province.pc1, province.pc2, province.pc3, province.stress_index],
    itemStyle: { color: getClusterColor(province.cluster_label), opacity: .9 },
  }));
  const option3d = {
    tooltip,
    xAxis3D: { name: `PC1 ${formatNumber(pca.explained_variance_pc1 * 100)}%`, type: "value" },
    yAxis3D: { name: `PC2 ${formatNumber(pca.explained_variance_pc2 * 100)}%`, type: "value" },
    zAxis3D: { name: `PC3 ${formatNumber(pca.explained_variance_pc3 * 100)}%`, type: "value" },
    grid3D: {
      boxWidth: 130,
      boxDepth: 95,
      boxHeight: 75,
      environment: "#f8faf9",
      axisLine: { lineStyle: { color: "#829092" } },
      axisPointer: { lineStyle: { color: "#FF5722" } },
      splitLine: { lineStyle: { color: "rgba(48,56,65,.12)" } },
      viewControl: {
        projection: "perspective",
        alpha: 18,
        beta: 34,
        distance: 190,
        rotateSensitivity: 1.2,
        zoomSensitivity: 1.1,
        panSensitivity: 1,
      },
      light: { main: { intensity: 1.1, shadow: true }, ambient: { intensity: .65 } },
    },
    series: [{
      type: "scatter3D",
      data: points3d,
      symbolSize: (value) => 8 + value[3] / 11,
      emphasis: { itemStyle: { color: "#FF5722", opacity: 1 } },
    }],
  };
  const option2d = {
    ...chartBase,
    grid: { left: 55, right: 35, top: 35, bottom: 55 },
    xAxis: { name: `PC1 ${formatNumber(pca.explained_variance_pc1 * 100)}%`, nameLocation: "middle", nameGap: 31, splitLine: { lineStyle: { color: "#E4E8E8" } } },
    yAxis: { name: `PC2 ${formatNumber(pca.explained_variance_pc2 * 100)}%`, nameLocation: "middle", nameGap: 35, splitLine: { lineStyle: { color: "#E4E8E8" } } },
    tooltip: {
      ...tooltip,
      trigger: "item",
      formatter: ({ data }) => `<b>${data.name}</b><br/>${data.cluster}<br/>PC1: ${data.value[0].toFixed(2)} · PC2: ${data.value[1].toFixed(2)}`,
    },
    series: [{
      type: "scatter",
      symbolSize: (value) => 9 + value[2] / 10,
      data: provinces.map((province) => ({
        name: province.display_name,
        value: [province.pc1, province.pc2, province.stress_index],
        cluster: province.cluster_label,
        itemStyle: { color: getClusterColor(province.cluster_label), opacity: 0.86 },
      })),
      markLine: {
        silent: true,
        symbol: "none",
        lineStyle: { color: "rgba(48,56,65,.35)", width: 1 },
        data: [{ xAxis: 0 }, { yAxis: 0 }],
      },
    }],
  };
  return (
    <div className="pca-explorer">
      <div className="pca-toolbar">
        <div><b>{mode === "3d" ? "Ruang PCA tiga dimensi" : "Proyeksi PCA dua dimensi"}</b><span>{mode === "3d" ? "Geser untuk memutar. Scroll untuk memperbesar." : "Arahkan kursor ke titik untuk melihat provinsi."}</span></div>
        <div className="pca-mode"><button className={mode === "3d" ? "active" : ""} onClick={() => setMode("3d")}>3D Interaktif</button><button className={mode === "2d" ? "active" : ""} onClick={() => setMode("2d")}>2D Ringkas</button></div>
      </div>
      <ReactECharts option={mode === "3d" ? option3d : option2d} notMerge style={{ height: 500 }} />
      <aside className="pca-reading">
        <span>Explained variance</span>
        <strong>{formatNumber(pca.explained_variance_total * 100)}%</strong>
        <div><b>PC1</b><i><i style={{ width: `${pca.explained_variance_pc1 * 100}%` }} /></i><em>{formatNumber(pca.explained_variance_pc1 * 100)}%</em></div>
        <div><b>PC2</b><i><i style={{ width: `${pca.explained_variance_pc2 * 100}%` }} /></i><em>{formatNumber(pca.explained_variance_pc2 * 100)}%</em></div>
        <div><b>PC3</b><i><i style={{ width: `${pca.explained_variance_pc3 * 100}%` }} /></i><em>{formatNumber(pca.explained_variance_pc3 * 100)}%</em></div>
        <p>Titik yang berdekatan memiliki pola enam indikator dasar yang lebih serupa. Warna menunjukkan cluster struktural.</p>
      </aside>
    </div>
  );
}

function ClusterDirectory({ clustering, provinces }) {
  const [selectedCluster, setSelectedCluster] = useState(clustering.profiles[0]?.cluster || 1);
  const provinceLookup = Object.fromEntries(provinces.map((province) => [province.display_name, province]));
  return (
    <div className="cluster-directory-wrap">
      <div className="cluster-global-legend">
        <span><i className="cluster-mark" />Garis kartu menunjukkan identitas cluster</span>
        <span><i className="score-dot" />Titik menunjukkan strata skor komposit</span>
      </div>
      <div className="cluster-mobile-tabs" aria-label="Pilih cluster">
        {clustering.profiles.map((profile) => (
          <button
            key={profile.cluster}
            className={selectedCluster === profile.cluster ? "active" : ""}
            style={{ "--cluster": getClusterColor(profile.label) }}
            onClick={() => setSelectedCluster(profile.cluster)}
          >
            <b>C{profile.cluster}</b>
            <span>{profile.label}</span>
            <small>{profile.size} provinsi</small>
          </button>
        ))}
      </div>
      <div className="cluster-directory">
        {clustering.profiles.map((profile) => (
          <article key={profile.cluster} className={selectedCluster === profile.cluster ? "mobile-active" : ""} style={{ "--cluster": getClusterColor(profile.label) }}>
            <header><span>C{profile.cluster}</span><div><h4>{profile.label}</h4><small>{profile.size} provinsi</small></div></header>
            <p className="cluster-description">{profile.description}</p>
            <div className="cluster-metrics">
              <span>Ketersediaan <b>{formatNumber(profile.mean_availability_risk)}</b></span>
              <span>Kecukupan energi <b>{formatNumber(profile.mean_energy_risk)}</b></span>
              <span>Kecukupan protein <b>{formatNumber(profile.mean_protein_risk)}</b></span>
            </div>
            <div className="province-chips">{profile.members.map((member) => {
              const record = provinceLookup[member];
              const stratum = getRiskStratum(record?.stress_index || 0);
              return (
                <span key={member} style={{ "--member-color": getClusterColor(profile.label) }}>
                  <b>{member}</b>
                  <i><em style={{ background: stratum.color }} />{stratum.short} • {formatNumber(record?.stress_index)}</i>
                </span>
              );
            })}</div>
          </article>
        ))}
      </div>
    </div>
  );
}

function CommodityExplorer({ prices }) {
  const commodities = useMemo(() => [...new Set(prices.map((item) => item.Komoditas))], [prices]);
  const provinces = useMemo(
    () => [...new Set(prices.map((item) => item.display_name))].sort(),
    [prices],
  );
  const [commodity, setCommodity] = useState(commodities[0] || "Beras Medium");
  const [province, setProvince] = useState("DKI Jakarta");
  useEffect(() => {
    if (commodities.length && !commodities.includes(commodity)) setCommodity(commodities[0]);
  }, [commodities, commodity]);
  const rows = prices
    .filter((item) => item.Komoditas === commodity && item.display_name === province)
    .sort((a, b) => a.month_no - b.month_no);
  const comparison = prices
    .filter((item) => item.Komoditas === commodity)
    .reduce((accumulator, item) => {
      accumulator[item.display_name] ??= [];
      accumulator[item.display_name].push(item.price);
      return accumulator;
    }, {});
  const ranking = Object.entries(comparison)
    .map(([name, values]) => ({ name, value: values.reduce((a, b) => a + b, 0) / values.length }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10)
    .reverse();
  const lineOption = {
    ...chartBase,
    xAxis: { type: "category", data: rows.map((item) => item.Bulan), axisLabel: { rotate: 30 } },
    yAxis: { type: "value", axisLabel: { formatter: (value) => `${Math.round(value / 1000)}k` }, splitLine: { lineStyle: { color: "#E5E8E9" } } },
    series: [{
      type: "line",
      smooth: true,
      data: rows.map((item) => ({
        value: item.price,
        symbol: item.imputed ? "diamond" : "circle",
        itemStyle: { color: item.imputed ? palette.orange : palette.teal },
      })),
      lineStyle: { color: palette.teal, width: 3 },
      areaStyle: { color: "rgba(118,171,174,.18)" },
    }],
  };
  const rankOption = {
    ...chartBase,
    grid: { left: 115, right: 25, top: 10, bottom: 25 },
    xAxis: { type: "value", axisLabel: { formatter: (value) => `${Math.round(value / 1000)}k` }, splitLine: { lineStyle: { color: "#E5E8E9" } } },
    yAxis: { type: "category", data: ranking.map((item) => item.name), axisLabel: { fontSize: 12 } },
    series: [{
      type: "bar",
      data: ranking.map((item) => item.value),
      itemStyle: { color: palette.orange, borderRadius: [0, 5, 5, 0] },
      barWidth: 11,
    }],
  };
  const valid = rows.map((item) => item.price);
  const cv = valid.length
    ? Math.sqrt(valid.reduce((sum, value) => sum + (value - valid.reduce((a, b) => a + b, 0) / valid.length) ** 2, 0) / valid.length) /
      (valid.reduce((a, b) => a + b, 0) / valid.length)
    : 0;
  return (
    <div className="explorer-layout">
      <div className="filter-bar glass">
        <label>Komoditas
          <select value={commodity} onChange={(event) => setCommodity(event.target.value)}>
            {commodities.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Provinsi
          <select value={province} onChange={(event) => setProvince(event.target.value)}>
            {provinces.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <div className="mini-stat"><span>Rata-rata 2025</span><b>{formatRupiah(valid.reduce((a, b) => a + b, 0) / Math.max(valid.length, 1))}</b></div>
        <div className="mini-stat"><span>Volatilitas / CV</span><b>{formatNumber(cv * 100)}%</b></div>
      </div>
      <article className="chart-card glass">
        <div className="card-heading"><div><span>Monthly Price Trend</span><h3>Tren harga bulanan</h3></div><small>◆ = nilai hasil imputasi</small></div>
        <ReactECharts option={lineOption} style={{ height: 340 }} />
      </article>
      <article className="chart-card glass">
        <div className="card-heading"><div><span>Province Comparison</span><h3>10 harga rata-rata tertinggi</h3></div></div>
        <ReactECharts option={rankOption} style={{ height: 340 }} />
      </article>
    </div>
  );
}

function ForecastSection({ historical, forecast, quality }) {
  const published = quality.forecasting.models.filter((item) => item.published);
  const [commodity, setCommodity] = useState(published[0]?.commodity || "");
  useEffect(() => {
    if (published.length && !published.some((item) => item.commodity === commodity)) {
      setCommodity(published[0].commodity);
    }
  }, [published, commodity]);
  const history = historical.filter((item) => item.commodity === commodity);
  const projection = forecast.filter((item) => item.commodity === commodity);
  const metric = published.find((item) => item.commodity === commodity);
  const forecastPoints = projection.map((item) => [
    Date.UTC(2026, item.month - 1, 1),
    item.forecast,
  ]);
  const lowerPoints = projection.map((item) => [
    Date.UTC(2026, item.month - 1, 1),
    item.lower,
  ]);
  const upperPoints = projection.map((item) => [
    Date.UTC(2026, item.month - 1, 1),
    item.upper,
  ]);
  const option = {
    ...chartBase,
    legend: { data: ["Historis", "Forecast", "Lower 95%", "Upper 95%"], top: 8 },
    xAxis: {
      type: "time",
      min: Date.UTC(2021, 0, 1),
      max: Date.UTC(2026, 11, 15),
      axisLabel: {
        rotate: 35,
        formatter: (value) => new Date(value).toLocaleDateString("id-ID", { year: "numeric", month: "short" }),
      },
    },
    yAxis: { type: "value", axisLabel: { formatter: (value) => `${Math.round(value / 1000)}k` }, splitLine: { lineStyle: { color: "#E5E8E9" } } },
    series: [
      {
        name: "Historis",
        type: "line",
        data: history.map((item) => [new Date(`${item.date}T00:00:00Z`).getTime(), item.price]),
        showSymbol: false,
        lineStyle: { color: palette.ink, width: 2 },
      },
      {
        name: "Forecast",
        type: "line",
        data: [
          ...(history.length ? [[new Date(`${history.at(-1).date}T00:00:00Z`).getTime(), history.at(-1).price]] : []),
          ...forecastPoints,
        ],
        showSymbol: true,
        symbolSize: 5,
        lineStyle: { color: palette.orange, width: 3 },
        itemStyle: { color: palette.orange },
        areaStyle: { color: "rgba(255,87,34,.08)" },
        z: 6,
      },
      {
        name: "Lower 95%",
        type: "line",
        data: lowerPoints,
        symbol: "none",
        lineStyle: { color: "rgba(255,87,34,.4)", type: "dashed", width: 1 },
      },
      {
        name: "Upper 95%",
        type: "line",
        data: upperPoints,
        symbol: "none",
        lineStyle: { color: "rgba(255,87,34,.4)", type: "dashed", width: 1 },
      },
    ],
  };
  return (
    <div className="forecast-layout">
      <div className="forecast-summary glass">
        <span className="eyebrow">Forecast Detail / Detail Ramalan</span>
        <h3>{commodity}</h3>
        <select value={commodity} onChange={(event) => setCommodity(event.target.value)}>
          {published.map((item) => <option key={item.commodity}>{item.commodity}</option>)}
        </select>
        <div className="quality-score">
          <div><span>Model terpilih</span><b>{metric?.model}</b></div>
          <div><span>Forecast accuracy</span><b>{formatNumber(metric?.accuracy)}%</b></div>
          <div><span>MAPE</span><b>{formatNumber(metric?.mape)}%</b></div>
          <div><span>RMSE</span><b>{formatRupiah(metric?.rmse)}</b></div>
        </div>
        <StatusPill>Akurasi validasi {formatNumber(metric?.accuracy)}%</StatusPill>
        <p>Rentang atas dan bawah menunjukkan interval prediksi 95% untuk membantu membaca ketidakpastian harga.</p>
      </div>
      <article className="chart-card glass forecast-chart" data-history-count={history.length} data-projection-count={projection.length}>
        <ReactECharts option={option} style={{ height: 440 }} />
      </article>
    </div>
  );
}

function QualityCard({ icon: Icon, title, subtitle, score, metric, note }) {
  return (
    <article className="quality-card glass">
      <div className="quality-icon"><Icon /></div>
      <div>
        <span>{subtitle}</span>
        <h3>{title}</h3>
      </div>
      <strong>{score}</strong>
      <StatusPill>{metric}</StatusPill>
      <p>{note}</p>
    </article>
  );
}

function ClusterChart({ provinces, quality }) {
  const clustering = quality.analysis.clustering;
  if (!clustering.passed) return null;
  const groups = [...new Set(provinces.map((item) => item.cluster_label))];
  const colors = {
    "Production Supported, Utilization Watch": "#76ABAE",
    "Supply Constrained, Consumption Adequate": "#F2C14E",
    "Structural Vulnerability Priority": "#FF5722",
  };
  const option = {
    ...chartBase,
    grid: { left: 55, right: 25, top: 45, bottom: 38 },
    legend: { top: 5, textStyle: { fontSize: 12 } },
    xAxis: { name: "Structural vulnerability axis", splitLine: { lineStyle: { color: "#E4E8E8" } } },
    yAxis: { show: false, min: -1, max: 1 },
    tooltip: {
      ...chartBase.tooltip,
      formatter: ({ data }) => `<b>${data.name}</b><br/>${data.cluster}<br/>Axis: ${data.value[0].toFixed(2)}`,
    },
    series: groups.map((group, groupIndex) => ({
      name: group,
      type: "scatter",
      symbolSize: 13,
      data: provinces
        .filter((item) => item.cluster_label === group)
        .map((item, index) => ({
          name: item.display_name,
          cluster: group,
          value: [item.cluster_axis, ((index % 5) - 2) * 0.12 + groupIndex * 0.03],
        })),
      itemStyle: { color: colors[group] || palette.teal, opacity: 0.85 },
    })),
  };
  return <ReactECharts option={option} style={{ height: 190 }} />;
}

function ExportOverview({ provinces, quality, signals, exportRef }) {
  const sorted = [...provinces].sort((a, b) => b.stress_index - a.stress_index);
  const average = provinces.reduce((sum, item) => sum + item.stress_index, 0) / provinces.length;
  const minimumAccuracy = Math.min(
    ...quality.forecasting.models.filter((item) => item.published).map((item) => item.accuracy),
  );
  return (
    <div className="export-overview" ref={exportRef}>
      <header>
        <div><span>OFFICIAL STATISTICS • 2025</span><h1>Indonesian Food Stress</h1></div>
        <strong>INDONESIA</strong>
      </header>
      <div className="export-lead">
        <div>
          <small>National average</small><b>{formatNumber(average)}</b>
          <p>Composite analytical score across 38 Indonesian provinces.</p>
        </div>
        <div className="export-kpis">
          <span><small>Highest stress</small><b>{sorted[0].display_name}</b><em>{formatNumber(sorted[0].stress_index)}</em></span>
          <span><small>Lowest stress</small><b>{sorted.at(-1).display_name}</b><em>{formatNumber(sorted.at(-1).stress_index)}</em></span>
          <span><small>Forecast models</small><b>{quality.forecasting.published_count} commodities</b><em>90%+</em></span>
          <span><small>Clustering</small><b>{quality.analysis.clustering.best_clusters} groups</b><em>{formatNumber(quality.analysis.clustering.best_silhouette, 3)}</em></span>
        </div>
      </div>
      <div className="export-ranking">
        <div><h2>Highest Food Stress</h2>{sorted.slice(0, 6).map((item) => <span key={item.province}><b>#{item.rank}</b>{item.display_name}<em>{formatNumber(item.stress_index)}</em></span>)}</div>
        <div><h2>Analytical Summary</h2>
          <span><Sparkles />KNN Imputation <em>{formatNumber(Math.min(...quality.imputation.knn_validation.map((item) => item.accuracy)))}%</em></span>
          <span><FlaskConical />PCA • explained variance <em>{formatNumber(quality.analysis.pca.explained_variance_total * 100)}%</em></span>
          <span><Layers3 />Structural Clustering <em>{formatNumber(quality.analysis.clustering.best_silhouette, 3)}</em></span>
          <span><BarChart3 />Forecasting • akurasi minimum <em>{formatNumber(minimumAccuracy)}%</em></span>
          <span><ShieldCheck />Validasi PoU • Pearson <em>{formatNumber(signals.benchmarks.pou.pearson, 3)}</em></span>
        </div>
      </div>
      <footer>Badan Pangan Nasional • BPS • Badan Informasi Geospasial <span>{signals.data_registry.length} dataset terpetakan • Indeks analitis akademik</span></footer>
    </div>
  );
}

function App() {
  const { data, error } = useDashboardData();
  const [activeTab, setActiveTab] = useState("home");
  const [selectedProvince, setSelectedProvince] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [landingNavVisible, setLandingNavVisible] = useState(false);
  const [exportState, setExportState] = useState("idle");
  const exportRef = useRef(null);

  useEffect(() => {
    if (activeTab !== "home") {
      setLandingNavVisible(false);
      return undefined;
    }
    const revealNavigation = (event) => {
      if (event.clientY <= 90) setLandingNavVisible(true);
      if (event.clientY >= 135) setLandingNavVisible(false);
    };
    window.addEventListener("mousemove", revealNavigation);
    return () => window.removeEventListener("mousemove", revealNavigation);
  }, [activeTab]);

  if (error) return <div className="loading-screen">Gagal memuat data: {error.message}</div>;
  if (!data) return <div className="loading-screen"><div className="loader" /><span>Preparing official statistics...</span></div>;

  const { provinces, prices, historical, forecast, quality, signals, geo } = data;
  const sorted = [...provinces].sort((a, b) => b.stress_index - a.stress_index);
  const highest = sorted[0];
  const lowest = sorted.at(-1);
  const average = provinces.reduce((sum, item) => sum + item.stress_index, 0) / provinces.length;
  const publishedForecasts = quality.forecasting.models.filter((item) => item.published);
  const minimumForecastAccuracy = Math.min(...publishedForecasts.map((item) => item.accuracy));
  const pca = quality.analysis.pca;
  const clustering = quality.analysis.clustering;
  const benchmark = quality.analysis.benchmark;
  const riskSummary = Object.entries(
    provinces.reduce((counts, province) => {
      const category = getRiskStratum(province.stress_index).label;
      counts[category] = (counts[category] || 0) + 1;
      return counts;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const tabs = [
    ["home", "Beranda"],
    ["map", "Peta"],
    ["index", "Indeks"],
    ["signals", "Sinyal"],
    ["prices", "Harga"],
    ["forecast", "Forecast"],
    ["method", "Metodologi"],
  ];

  const navigate = (tab) => {
    setActiveTab(tab);
    setMenuOpen(false);
    setSelectedProvince(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const downloadSnapshot = async () => {
    if (!exportRef.current || exportState === "working") return;
    try {
      setExportState("working");
      exportRef.current.classList.add("capture-mode");
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const image = await toPng(exportRef.current, {
        pixelRatio: 2,
        backgroundColor: "#F5F5F5",
        cacheBust: true,
      });
      const link = document.createElement("a");
      link.download = `Indonesian-Food-Stress-Overview-2025-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = image;
      link.click();
      setExportState("done");
      window.setTimeout(() => setExportState("idle"), 6000);
    } catch (downloadError) {
      console.error(downloadError);
      setExportState("error");
      window.setTimeout(() => setExportState("idle"), 6000);
    } finally {
      exportRef.current?.classList.remove("capture-mode");
    }
  };

  const TabTitle = ({ eyebrow, title, description, action }) => (
    <SectionTitle eyebrow={eyebrow} title={title} description={description} action={action} />
  );

  return (
    <div className={`app-shell tab-app tab-${activeTab} ${landingNavVisible ? "landing-nav-visible" : ""}`}>
      <div className="landing-nav-sensor" aria-hidden="true" />
      <nav className="topbar bold-nav">
        <button className="brand brand-button" onClick={() => navigate("home")}>
          <span><Leaf /></span><div><b>INDONESIAN FOOD STRESS</b><small>Official Statistics</small></div>
        </button>
        <button className="mobile-menu" aria-label="Buka navigasi" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Menu /></button>
        <div className={`nav-links tab-links ${menuOpen ? "open" : ""}`}>
          {tabs.map(([id, label]) => (
            <button key={id} aria-current={activeTab === id ? "page" : undefined} className={activeTab === id ? "active" : ""} onClick={() => navigate(id)}>{label}</button>
          ))}
        </div>
        <div className="nav-actions">
          <button className="export-button" onClick={downloadSnapshot}>
            {exportState === "working" ? <span className="tiny-loader" /> : exportState === "done" ? <CheckCircle2 /> : <Download />}
            {exportState === "working" ? "Rendering..." : exportState === "done" ? "Tersimpan" : "Export overview"}
          </button>
        </div>
      </nav>

      <main className="tab-main">
        <AnimatePresence mode="popLayout">
          {activeTab === "home" && (
            <motion.section className="tab-page landing-page" key="home" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <section className="landing-hero">
                <img src="/landing-farmers.jpg" className="landing-photo" alt="Petani memanen padi di Indonesia" />
                <div className="landing-overlay" />
                <div className="landing-grid">
                  <motion.div className="landing-copy" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6, ease: "easeOut" }}>
                    <span className="landing-kicker"><i /> Indonesia • Food intelligence • 2025</span>
                    <h1><span>Tekanan pangan</span><span>terlihat lebih jelas</span><em>ketika datanya bercerita.</em></h1>
                    <p>Satu ruang analisis untuk membaca ketersediaan, akses, pemanfaatan, dan stabilitas pangan di 38 provinsi Indonesia.</p>
                    <div className="hero-actions">
                      <button className="primary-button vibrant" onClick={() => navigate("map")}>Mulai dari peta <ArrowUpRight /></button>
                      <a className="outline-light" href="#cerita">Lihat ringkasan <ChevronDown /></a>
                    </div>
                  </motion.div>
                  <div className="landing-data">
                    <div className="hero-index-ring"><span>Rata-rata nasional</span><strong>{formatNumber(average)}</strong><small>Indonesian Food Stress</small></div>
                    <div className="landing-stats">
                      <span><b>38</b><small>Provinsi dianalisis</small></span>
                      <span><b>10</b><small>Komoditas utama</small></span>
                      <span><b>{publishedForecasts.length}</b><small>Model forecast 2026</small></span>
                      <span><b>{formatNumber(clustering.best_silhouette, 3)}</b><small>Kohesi 3 cluster</small></span>
                    </div>
                  </div>
                </div>
                <div className="landing-bottom">
                  <span><ShieldCheck /> BPS • Badan Pangan Nasional • BIG</span><span><Gauge /> Desember 2025 tersedia</span>
                  <a href="#cerita">Ikuti ceritanya <ArrowDownRight /></a>
                </div>
              </section>

              <div className="story-shell" id="cerita">
                <section className="story-intro">
                  <div className="story-number">01</div>
                  <div>
                    <span className="story-kicker">The question / Pertanyaan utama</span>
                    <h2>Harga tinggi tidak selalu menceritakan seluruh tekanan.</h2>
                  </div>
                    <p>Sebuah provinsi dapat menghadapi tekanan bukan hanya karena harga, tetapi juga karena pasokan terbatas, daya beli lemah, atau pemanfaatan pangan yang tertinggal. Empat pilar menyatukan sinyal tersebut tanpa menghitung IKP dua kali.</p>
                </section>

                <section className="story-finding glass-dark">
                  <div className="finding-copy">
                    <span className="story-kicker">National picture / Gambaran nasional</span>
                    <h2>Dari 38 provinsi, tekanan membentuk spektrum, bukan sekadar peringkat.</h2>
                    <p><strong>{highest.display_name}</strong> mencatat indeks tertinggi ({formatNumber(highest.stress_index)}), sementara <strong>{lowest.display_name}</strong> berada pada nilai terendah ({formatNumber(lowest.stress_index)}). Peta membantu melihat kedekatan geografis; cluster mengungkap kemiripan strukturnya.</p>
                    <button className="text-action" onClick={() => navigate("map")}>Buka peta interaktif <ArrowUpRight /></button>
                  </div>
                  <div className="risk-spectrum" aria-label="Distribusi kategori tekanan">
                    {riskSummary.map(([category, count]) => (
                      <div key={category}>
                        <span><i style={{ background: getRiskStratum(provinces.find((province) => getRiskStratum(province.stress_index).label === category)?.stress_index || 0).color }} />{category}</span>
                        <b>{count} <small>provinsi</small></b>
                        <em><i style={{ width: `${(count / provinces.length) * 100}%`, background: riskStrata.find((stratum) => stratum.label === category)?.color }} /></em>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="story-method">
                  <div className="story-heading">
                    <span className="story-number">02</span>
                    <div><span className="story-kicker">How it reads / Cara membaca</span><h2>Empat pilar bergerak menjadi satu sinyal.</h2></div>
                  </div>
                  <div className="composite-context glass-dark">
                    <div><span>Composite score / Skor komposit</span><h3>Nilai 0 sampai 100 dibentuk dari empat pilar risiko dengan bobot setara.</h3></div>
                    <p>Data harga bersumber dari Badan Pangan Nasional. Produksi, populasi, kemiskinan, pengeluaran makanan, energi, dan protein bersumber dari BPS. IKP dipakai hanya sebagai benchmark eksternal, sedangkan batas peta bersumber dari BIG.</p>
                    <div className="source-badges"><span>Badan Pangan Nasional</span><span>BPS</span><span>BIG</span></div>
                  </div>
                  <div className="dimension-grid">
                    {Object.entries(quality.analysis.formula_weights).map(([key, weight], index) => (
                      <article key={key}>
                        <span>0{index + 1}</span>
                        <Gauge />
                        <h3>{componentLabels[key]}</h3>
                        <p>{componentSources[key]}</p>
                        <b>{formatNumber(weight * 100, 0)}%</b>
                        <i><i style={{ width: `${weight * 100 * 3.4}%` }} /></i>
                      </article>
                    ))}
                  </div>
                </section>

                <section className="story-routes">
                  <div className="story-heading">
                    <span className="story-number">03</span>
                    <div><span className="story-kicker">Explore the evidence / Jelajahi bukti</span><h2>Setiap pertanyaan memiliki ruang analisisnya sendiri.</h2></div>
                  </div>
                  <div className="route-grid">
                    {[
                      ["map", Globe2, "Peta", "Di mana tekanan terkonsentrasi?", "38 provinsi • 4 kategori"],
                      ["index", Layers3, "Indeks & Cluster", "Provinsi mana yang memiliki struktur serupa?", `3 cluster • ${formatNumber(clustering.best_silhouette, 3)}`],
                      ["signals", Gauge, "Sinyal", "Apa yang menjelaskan dan memvalidasi tekanan?", "PoU • PPH • SKPG • rantai pasok"],
                      ["prices", BarChart3, "Harga", "Bagaimana harga bergerak sepanjang 2025?", "10 komoditas • bulanan"],
                      ["forecast", Sparkles, "Forecast", "Ke mana arah harga pada 2026?", `${publishedForecasts.length} komoditas • interval 95%`],
                    ].map(([id, Icon, title, question, detail]) => (
                      <button key={id} onClick={() => navigate(id)}>
                        <span><Icon /></span><small>{title}</small><h3>{question}</h3><p>{detail}</p><ArrowUpRight />
                      </button>
                    ))}
                  </div>
                </section>

                <section className="story-closing">
                  <div><span className="story-kicker">Start exploring / Mulai menjelajah</span><h2>Dari gambaran nasional menuju detail provinsi.</h2></div>
                  <p>Mulai dengan peta, bandingkan indeks, baca sinyal eksternal, telusuri harga, lalu lihat arah forecast. Seluruh tab tetap dapat diakses dari navigasi atas.</p>
                  <button className="primary-button vibrant" onClick={() => navigate("map")}>Buka intelligence workspace <ArrowUpRight /></button>
                </section>
                <footer className="landing-footer"><span>Indonesian Food Stress • Indonesia 2025</span><span>Indeks analitis akademik, bukan indeks resmi pemerintah.</span></footer>
              </div>
            </motion.section>
          )}

          {activeTab === "map" && (
            <motion.section className="tab-page workspace-page" key="map" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <TabTitle eyebrow="Spatial Intelligence / Intelijen Spasial" title="Peta tekanan pangan Indonesia" description="Bandingkan 38 provinsi melalui warna strata, lalu pilih wilayah untuk membuka empat pilar penyusun indeks." />
              <div className="map-workspace">
                <div className="map-dashboard vibrant-panel" onClick={() => selectedProvince && setSelectedProvince(null)}>
                  <IndonesiaMap geo={geo} provinces={provinces} selected={selectedProvince} onSelect={setSelectedProvince} />
                </div>
                <aside className="map-side">
                  <div className="side-kpi orange"><span>Highest stress</span><b>{highest.display_name}</b><strong>{formatNumber(highest.stress_index)}</strong></div>
                  <div className="side-kpi teal"><span>Lowest stress</span><b>{lowest.display_name}</b><strong>{formatNumber(lowest.stress_index)}</strong></div>
                  <div className="side-list">
                    <div className="side-list-heading"><div><small>National ranking</small><h3>Top priority</h3></div><b>Top 8</b></div>
                    {sorted.slice(0, 8).map((item) => (
                      <button key={item.province} onClick={() => setSelectedProvince(item)}>
                        <i>#{item.rank}</i><span>{item.display_name}<em><em style={{ width: `${item.stress_index}%`, background: getRiskStratum(item.stress_index).color }} /></em></span><b>{formatNumber(item.stress_index)}</b>
                      </button>
                    ))}
                  </div>
                </aside>
              </div>
            </motion.section>
          )}

          {activeTab === "index" && (
            <motion.section className="tab-page workspace-page" key="index" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <TabTitle eyebrow="Composite Analytics / Analitik Komposit" title="Indeks, PCA, dan cluster struktural" description="Baca posisi setiap provinsi melalui peringkat nasional, ruang kerentanan PCA, dan tiga kelompok struktur pangan." action={<a className="download-link" href="/data/province_master_2025.csv" download><Download /> Data CSV</a>} />
              <div className="index-workspace">
                <article className="chart-card vivid-card pca-card">
                  <div className="card-heading"><div><span>Principal Component Analysis</span><h3>Peta dimensi kerentanan provinsi</h3></div><StatusPill>KMO {formatNumber(pca.kmo, 3)}</StatusPill></div>
                  <PcaChart provinces={provinces} quality={quality} />
                </article>
                <article className="chart-card vivid-card cluster-card">
                  <div className="card-heading">
                    <div><span>Balanced Structural Food Typology</span><h3>Provinsi dalam setiap cluster</h3></div>
                    <div className="cluster-quality-pills">
                      <StatusPill>Silhouette {formatNumber(clustering.best_silhouette, 3)}</StatusPill>
                      <StatusPill>Ukuran {clustering.cluster_sizes.join(" / ")}</StatusPill>
                    </div>
                  </div>
                  <div className="strata-rule">
                    <div><b>Cluster struktural seimbang</b><span>C1, C2, dan C3 berasal dari kemiripan ketersediaan, kecukupan energi, dan kecukupan protein dengan batas minimum 10 provinsi per cluster.</span></div>
                    <div><b>Strata skor komposit</b><span>Low 0 sampai 24,9 • Moderate 25 sampai 49,9 • High 50 sampai 74,9 • Very High 75 sampai 100.</span></div>
                  </div>
                  <ClusterDirectory clustering={clustering} provinces={provinces} />
                </article>
                <article className="chart-card vivid-card ranking-vivid">
                  <div className="card-heading"><div><span>National Ranking</span><h3>Seluruh peringkat provinsi</h3></div><StatusPill>Rata-rata {formatNumber(average)}</StatusPill></div>
                  <RankingChart provinces={provinces} />
                </article>
              </div>
            </motion.section>
          )}

          {activeTab === "signals" && (
            <motion.section className="tab-page workspace-page signals-page" key="signals" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <TabTitle
                eyebrow="Diagnostic Intelligence / Intelijen Diagnostik"
                title="Sinyal yang menjelaskan tekanan pangan"
                description="Validasi indeks dengan IKP, PoU, dan PPH; baca SKPG bulanan; lalu telusuri rantai harga, distribusi, serta struktur konsumsi tanpa memasukkan ulang data tersebut ke formula."
                action={<a className="download-link" href="/data/producer_consumer_transmission_2025.csv" download><Download /> Data diagnostik</a>}
              />
              <SignalsSection signals={signals} provinces={provinces} />
            </motion.section>
          )}

          {activeTab === "prices" && (
            <motion.section className="tab-page workspace-page" key="prices" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <TabTitle eyebrow="Commodity Explorer / Eksplorasi Komoditas" title="Harga pangan dalam detail" description="Pilih komoditas dan provinsi untuk membandingkan tren bulanan, volatilitas, serta posisi harga antarwilayah sepanjang 2025." action={<a className="download-link" href="/data/prices_provincial_2025_clean.csv" download><Download /> Data CSV</a>} />
              <CommodityExplorer prices={prices} />
            </motion.section>
          )}

          {activeTab === "forecast" && (
            <motion.section className="tab-page workspace-page forecast-tab" key="forecast" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <TabTitle eyebrow="Price Outlook / Proyeksi Harga" title="Harga pangan nasional 2026" description={`Proyeksi ${publishedForecasts.length} komoditas dengan akurasi validasi di atas 90%, disertai rentang prediksi untuk membaca ketidakpastian.`} action={<a className="download-link" href="/data/forecast_2026.csv" download><Download /> Forecast CSV</a>} />
              <ForecastSection historical={historical} forecast={forecast} quality={quality} />
            </motion.section>
          )}

          {activeTab === "method" && (
            <motion.section className="tab-page workspace-page" key="method" initial={{ opacity: 0, zIndex: 2 }} animate={{ opacity: 1, zIndex: 2 }} exit={{ opacity: 1, zIndex: 1, transition: { duration: 0.32 } }} transition={{ duration: 0.32 }}>
              <TabTitle eyebrow="Methodology / Metodologi" title="Dari data mentah menjadi insight" description="Lihat metode, ukuran evaluasi, bobot indeks, jejak penggunaan data, serta proteksi terhadap penghitungan ganda." action={<a className="download-link" href="/data/quality.json" download><FileText /> Metadata</a>} />
              <div className="method-layout">
                <div className="method-flow" aria-label="Alur analisis">
                  <span><b>01</b>Data resmi<small>BPS • Bapanas • BIG</small></span>
                  <i>→</i><span><b>02</b>KNN Imputation<small>Melengkapi observasi</small></span>
                  <i>→</i><span><b>03</b>Composite Index<small>Empat pilar setara</small></span>
                  <i>→</i><span><b>04</b>Insight<small>Peta • cluster • forecast</small></span>
                </div>
                <div className="quality-grid">
                  <QualityCard icon={Sparkles} title="K-Nearest Neighbors" subtitle="Imputasi / Imputation" score={`${formatNumber(Math.min(...quality.imputation.knn_validation.map((item) => item.accuracy)))}%`} metric="Akurasi minimum" note="K terbaik dipilih per komoditas melalui simulasi nilai hilang." />
                  <QualityCard icon={FlaskConical} title="Principal Component Analysis" subtitle="Analisis Komponen Utama" score={`${formatNumber(pca.explained_variance_total * 100)}%`} metric={`KMO ${formatNumber(pca.kmo, 3)}`} note="Tiga komponen utama merangkum sebagian besar variasi antardaerah." />
                  <QualityCard icon={Layers3} title="Balanced Average Linkage" subtitle="Pengelompokan Struktural" score={formatNumber(clustering.best_silhouette, 3)} metric="Silhouette score" note={`Tiga kelompok seimbang dengan anggota ${clustering.cluster_sizes.join(", ")} provinsi dan rasio keseimbangan ${formatNumber(clustering.balance_ratio, 3)}.`} />
                  <QualityCard icon={BarChart3} title="Time-Series Forecasting" subtitle="Peramalan Deret Waktu" score={`${formatNumber(minimumForecastAccuracy)}%`} metric="Akurasi minimum" note={`${publishedForecasts.length} komoditas menggunakan SARIMA, Exponential Smoothing, atau Seasonal Naive.`} />
                </div>
                <div className="method-analysis-grid">
                  <article className="formula-card vivid-card">
                    <div><span>Composite Index / Indeks Komposit</span><h3>Empat pilar dengan bobot setara</h3></div>
                    <div className="weight-method-grid">
                      {Object.entries(quality.analysis.formula_weights).map(([key, value]) => (
                        <div key={key}><span>{componentLabels[key]}</span><b>{formatNumber(value * 100, 0)}%</b><i><i style={{ width: `${value * 100 * 4}%` }} /></i></div>
                      ))}
                    </div>
                    <div className="benchmark-note">
                      <span>External benchmark / Pembanding eksternal</span>
                      <strong>IKP tidak masuk ke formula</strong>
                      <p>Pearson {formatNumber(benchmark.pearson_correlation, 3)} menunjukkan hubungan kuat dan Spearman {formatNumber(benchmark.spearman_correlation, 3)} menunjukkan hubungan moderat. IKP tetap terpisah agar tidak dihitung ganda.</p>
                    </div>
                    <p>Sumber data: Badan Pangan Nasional, BPS, dan BIG. Indeks ini merupakan analisis akademik, bukan indeks resmi pemerintah.</p>
                  </article>
                  <article className="correlation-card vivid-card">
                    <div className="card-heading"><div><span>Correlation Structure</span><h3>Hubungan antardimensi</h3></div></div>
                    <CorrelationChart quality={quality} />
                  </article>
                  <article className="method-details vivid-card">
                    <div><span>Clustering Details / Detail Pengelompokan</span><h3>Konfigurasi dan ukuran evaluasi</h3></div>
                    <dl>
                      <div><dt>Metode</dt><dd>{clustering.best_method}</dd></div>
                      <div><dt>Jumlah cluster</dt><dd>{clustering.best_clusters}</dd></div>
                      <div><dt>Silhouette</dt><dd>{formatNumber(clustering.best_silhouette, 4)}</dd></div>
                      <div><dt>Calinski Harabasz</dt><dd>{formatNumber(clustering.calinski_harabasz, 2)}</dd></div>
                      <div><dt>Davies Bouldin</dt><dd>{formatNumber(clustering.davies_bouldin, 3)}</dd></div>
                      <div><dt>Ukuran cluster</dt><dd>{clustering.cluster_sizes.join(" / ")}</dd></div>
                      <div><dt>Rasio keseimbangan</dt><dd>{formatNumber(clustering.balance_ratio, 3)}</dd></div>
                      <div><dt>Varians PCA</dt><dd>{formatNumber(clustering.pca_explained_variance * 100)}%</dd></div>
                    </dl>
                    <div className="feature-method">
                      <h4>Variabel dan bobot cluster</h4>
                      {Object.entries(clustering.feature_weights).map(([key, value]) => <span key={key}>{componentLabels[key]}<b>{formatNumber(value * 100, 0)}%</b></span>)}
                    </div>
                    <p>Pra-pemrosesan: Standard Scaling, pembobotan struktural, jarak cosine, dan average linkage. Konfigurasi dipilih hanya jika silhouette melampaui 0,7 dan ukuran ketiga kelompok tetap seimbang. PCA satu komponen hanya digunakan untuk visualisasi sumbu cluster.</p>
                  </article>
                </div>
                <DataRegistry registry={signals.data_registry} antiOverlap={quality.signals.anti_overlap_policy} />
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {selectedProvince && (
          <>
            <motion.div
              className="province-backdrop"
              aria-hidden="true"
              onPointerDown={() => setSelectedProvince(null)}
              onClick={() => setSelectedProvince(null)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
            />
            <ProvincePanel province={selectedProvince} onClose={() => setSelectedProvince(null)} />
          </>
        )}
      </AnimatePresence>

      <ExportOverview provinces={provinces} quality={quality} signals={signals} exportRef={exportRef} />
      <AnimatePresence>
        {exportState === "done" && <motion.div className="export-toast success" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}><CheckCircle2 /> PNG overview tersimpan di folder Downloads</motion.div>}
        {exportState === "error" && <motion.div className="export-toast error" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}><X /> Export gagal. Silakan coba lagi.</motion.div>}
      </AnimatePresence>
    </div>
  );
}

export default App;
