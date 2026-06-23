import { useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";
import {
  Activity,
  Database,
  Network,
  Scale,
  ShieldCheck,
  Utensils,
} from "lucide-react";

const palette = {
  ink: "#303841",
  teal: "#76ABAE",
  orange: "#FF5722",
  gold: "#F2C14E",
};

const months = [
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
];

const formatNumber = (value, digits = 1) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: digits }).format(value ?? 0);

const formatCompact = (value) =>
  new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value ?? 0);

const chartText = {
  color: palette.ink,
  fontFamily: "DM Sans, system-ui, sans-serif",
};

const tooltip = {
  backgroundColor: "rgba(30,38,44,.96)",
  borderWidth: 0,
  padding: 13,
  textStyle: { color: "#fff", fontSize: 12 },
  confine: true,
};

const socioeconomicLabels = {
  Kelompok_Penduduk_Miskin: "Kemiskinan",
  Rumah_Tangga_Lansia: "Rumah tangga lansia",
  "Penerima_Bantuan_Pangan_Non_Tunai_(BPNT)": "Penerima BPNT",
  Tidak_Ada_Pasar_Permanen: "Tanpa pasar permanen",
  Kejadian_Bencana: "Kejadian bencana",
  Topografi_Puncak: "Topografi puncak",
  Kepala_Rumah_Tangga_Tidak_Tamat_SD: "Pendidikan kepala rumah tangga",
  Dalam_Kawasan_Hutan: "Kawasan hutan",
  Sumber_Penghasilan_Dominan_Dari_Aspek_Pertanian: "Bergantung pada pertanian",
  Tidak_Ada_Pelayanan_Stunting: "Tanpa layanan stunting",
};

function SignalCard({ icon: Icon, label, value, detail, tone = "teal" }) {
  return (
    <article className={`signal-kpi tone-${tone}`}>
      <span><Icon /></span>
      <small>{label}</small>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  );
}

function ValidationPanel({ signals, provinces }) {
  const [benchmarkKey, setBenchmarkKey] = useState("pou_pct");
  const benchmarkMeta = {
    pou_pct: {
      label: "PoU",
      description: "Prevalensi ketidakcukupan konsumsi pangan",
      directionNote: "Nilai lebih tinggi berarti tekanan konsumsi lebih berat, sehingga korelasi positif adalah arah yang konsisten",
      correlation: signals.benchmarks.pou,
      color: palette.orange,
      suffix: "%",
    },
    pph_score: {
      label: "PPH",
      description: "Kualitas dan keragaman konsumsi pangan",
      directionNote: "Skor lebih tinggi berarti konsumsi lebih baik, sehingga korelasi negatif terhadap Food Stress adalah arah yang konsisten",
      correlation: signals.benchmarks.pph,
      color: palette.teal,
      suffix: "",
    },
    food_security_index: {
      label: "IKP",
      description: "Indeks Ketahanan Pangan sebagai acuan resmi",
      directionNote: "Skor lebih tinggi berarti ketahanan lebih baik, sehingga korelasi negatif terhadap Food Stress adalah arah yang konsisten",
      correlation: signals.benchmarks.ikp,
      color: palette.gold,
      suffix: "",
    },
  };
  const selected = benchmarkMeta[benchmarkKey];
  const points = provinces.map((province) => ({
    name: province.display_name,
    value: [province[benchmarkKey], province.stress_index],
    rank: province.rank,
  }));
  const scatterOption = {
    textStyle: chartText,
    grid: { left: 65, right: 28, top: 28, bottom: 58 },
    tooltip: {
      ...tooltip,
      trigger: "item",
      formatter: ({ data }) =>
        `<b>${data.name}</b><br/>${selected.label}: ${formatNumber(data.value[0])}${selected.suffix}<br/>Food Stress: ${formatNumber(data.value[1])}<br/>Peringkat #${data.rank}`,
    },
    xAxis: {
      name: selected.label,
      nameLocation: "middle",
      nameGap: 36,
      splitLine: { lineStyle: { color: "rgba(48,56,65,.09)" } },
    },
    yAxis: {
      name: "Food Stress",
      nameLocation: "middle",
      nameGap: 44,
      splitLine: { lineStyle: { color: "rgba(48,56,65,.09)" } },
    },
    series: [{
      type: "scatter",
      data: points,
      symbolSize: (value) => 8 + value[1] / 9,
      itemStyle: { color: selected.color, opacity: .82 },
      emphasis: { itemStyle: { color: palette.orange, opacity: 1 } },
    }],
  };

  const nationalSkpg = months.map((month, index) => {
    const rows = signals.skpg_monthly.filter((item) => item.month_no === index + 1);
    const mean = (key) => rows.reduce((sum, item) => sum + item[key], 0) / rows.length;
    return {
      month,
      availability: mean("availability"),
      access: mean("access"),
      utilization: mean("utilization"),
      composite: mean("composite"),
    };
  });
  const skpgOption = {
    textStyle: chartText,
    color: [palette.teal, palette.gold, palette.orange, palette.ink],
    tooltip: { ...tooltip, trigger: "axis" },
    legend: {
      top: 2,
      data: ["Ketersediaan", "Keterjangkauan", "Pemanfaatan", "Komposit"],
      textStyle: { fontSize: 12 },
    },
    grid: { left: 45, right: 20, top: 48, bottom: 42 },
    xAxis: {
      type: "category",
      data: nationalSkpg.map((item) => item.month.slice(0, 3)),
      axisLabel: { fontSize: 12 },
    },
    yAxis: {
      min: 1,
      max: 3,
      interval: 1,
      splitLine: { lineStyle: { color: "rgba(48,56,65,.09)" } },
    },
    series: [
      ["Ketersediaan", "availability"],
      ["Keterjangkauan", "access"],
      ["Pemanfaatan", "utilization"],
      ["Komposit", "composite"],
    ].map(([name, key]) => ({
      name,
      type: "line",
      smooth: true,
      symbolSize: 6,
      lineStyle: { width: name === "Komposit" ? 3 : 2 },
      data: nationalSkpg.map((item) => Number(item[key].toFixed(3))),
    })),
  };

  const highPou = [...provinces].sort((a, b) => b.pou_pct - a.pou_pct).slice(0, 8);

  return (
    <div className="signals-panel validation-panel">
      <article className="signal-chart-card scatter-card">
        <div className="signal-card-heading">
          <div>
            <span>External validation / Validasi eksternal</span>
            <h3>Apakah indeks bergerak bersama outcome resmi?</h3>
          </div>
          <select value={benchmarkKey} onChange={(event) => setBenchmarkKey(event.target.value)}>
            <option value="pou_pct">PoU</option>
            <option value="pph_score">PPH</option>
            <option value="food_security_index">IKP</option>
          </select>
        </div>
        <div className="validation-layout">
          <ReactECharts option={scatterOption} style={{ height: 390 }} />
          <aside className="validation-reading">
            <small>{selected.label}</small>
            <strong>{formatNumber(selected.correlation.pearson, 3)}</strong>
            <span>Korelasi Pearson</span>
            <div><b>Spearman</b><em>{formatNumber(selected.correlation.spearman, 3)}</em></div>
            <p>{selected.description}. {selected.directionNote}. Dataset ini hanya menguji arah hasil dan tidak masuk ke formula indeks.</p>
          </aside>
        </div>
      </article>

      <article className="signal-chart-card skpg-card">
        <div className="signal-card-heading">
          <div>
            <span>Monthly early warning / Peringatan bulanan</span>
            <h3>Gerak nasional SKPG sepanjang 2025</h3>
          </div>
          <span className="not-formula">Di luar formula</span>
        </div>
        <ReactECharts option={skpgOption} style={{ height: 330 }} />
        <p className="signal-note">SKPG adalah pembanding operasional bulanan. Skala ordinalnya tidak diharapkan identik dengan indeks tahunan.</p>
      </article>

      <article className="signal-list-card">
        <div className="signal-card-heading">
          <div>
            <span>Human impact / Dampak manusia</span>
            <h3>PoU tertinggi menurut provinsi</h3>
          </div>
        </div>
        <div className="impact-list">
          {highPou.map((province) => (
            <div key={province.province}>
              <b>#{province.rank}</b>
              <span>{province.display_name}<small>{formatCompact(province.undernourished_population)} penduduk</small></span>
              <em>{formatNumber(province.pou_pct)}%</em>
              <strong>{formatNumber(province.stress_index)}</strong>
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}

function SupplyPanel({ signals }) {
  const commodities = useMemo(
    () => [...new Set(signals.transmission.map((item) => item.commodity))].sort(),
    [signals.transmission],
  );
  const [commodity, setCommodity] = useState(commodities[0] || "");
  const transmission = signals.transmission
    .filter((item) => item.commodity === commodity)
    .sort((a, b) => b.gap_pct - a.gap_pct);
  const marginOption = {
    textStyle: chartText,
    grid: { left: 125, right: 35, top: 12, bottom: 38 },
    tooltip: {
      ...tooltip,
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (items) => {
        const item = items[0]?.data;
        return item
          ? `<b>${item.name}</b><br/>Harga produsen: Rp ${formatNumber(item.producer)}<br/>Harga konsumen: Rp ${formatNumber(item.consumer)}<br/>Selisih: ${formatNumber(item.value)}%`
          : "";
      },
    },
    xAxis: {
      type: "value",
      axisLabel: { formatter: (value) => `${value}%` },
      splitLine: { lineStyle: { color: "rgba(48,56,65,.09)" } },
    },
    yAxis: {
      type: "category",
      data: transmission.map((item) => item.display_name),
      axisLabel: { fontSize: 12 },
    },
    series: [{
      type: "bar",
      barMaxWidth: 18,
      data: transmission.map((item) => ({
        name: item.display_name,
        value: Number(item.gap_pct.toFixed(2)),
        producer: item.producer_price,
        consumer: item.consumer_price,
        itemStyle: {
          color: item.gap_pct >= 30 ? palette.orange : palette.teal,
          borderRadius: [0, 7, 7, 0],
        },
      })),
    }],
  };

  const routes = Object.values(signals.distribution.reduce((accumulator, item) => {
    const key = `${item.origin_display}|${item.destination_display}`;
    accumulator[key] ??= {
      name: `${item.origin_display} ke ${item.destination_display}`,
      value: 0,
    };
    accumulator[key].value += item.volume_kg;
    return accumulator;
  }, {})).sort((a, b) => b.value - a.value).slice(0, 10).reverse();
  const routeOption = {
    textStyle: chartText,
    grid: { left: 185, right: 35, top: 12, bottom: 38 },
    tooltip: {
      ...tooltip,
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (items) => `<b>${items[0].name}</b><br/>${formatNumber(items[0].value, 0)} kg`,
    },
    xAxis: {
      type: "value",
      axisLabel: { formatter: (value) => formatCompact(value) },
      splitLine: { lineStyle: { color: "rgba(48,56,65,.09)" } },
    },
    yAxis: {
      type: "category",
      data: routes.map((item) => item.name),
      axisLabel: { fontSize: 12, width: 175, overflow: "truncate" },
    },
    series: [{
      type: "bar",
      data: routes.map((item) => item.value),
      barMaxWidth: 17,
      itemStyle: { color: palette.gold, borderRadius: [0, 7, 7, 0] },
    }],
  };

  return (
    <div className="signals-panel supply-panel">
      <article className="signal-chart-card margin-card">
        <div className="signal-card-heading">
          <div>
            <span>Price chain / Rantai harga</span>
            <h3>Selisih harga produsen dan konsumen</h3>
          </div>
          <select value={commodity} onChange={(event) => setCommodity(event.target.value)}>
            {commodities.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <ReactECharts option={marginOption} style={{ height: 470 }} />
      </article>

      <aside className="coverage-column">
        <SignalCard icon={Database} label="Cakupan sumber produsen" value={`${signals.producer_report.coverage_provinces}/38`} detail="Provinsi tercatat pada sumber resmi" />
        <SignalCard
          icon={ShieldCheck}
          label="Model produsen lolos KNN"
          value={signals.producer_report.published_commodities.length}
          detail={`${commodities.length} komoditas memiliki pasangan harga konsumen pada grafik`}
          tone="orange"
        />
        <SignalCard icon={Activity} label="Bulan yang dilengkapi" value={formatNumber(signals.producer_report.imputed_months, 0)} detail="Nilai bulanan hasil KNN, ditandai pada data keluaran" tone="gold" />
        <div className="coverage-warning">
          <b>Tidak ada estimasi lintas provinsi</b>
          <p>Provinsi di luar cakupan sumber tidak dipaksakan memiliki nilai. Ini mencegah presisi semu pada diagnosis rantai harga.</p>
        </div>
      </aside>

      <article className="signal-chart-card routes-card">
        <div className="signal-card-heading">
          <div>
            <span>Food distribution / Distribusi pangan</span>
            <h3>Rute intervensi dengan volume terbesar</h3>
          </div>
          <span className="not-formula">{formatCompact(signals.coverage.distribution_volume_kg)} kg</span>
        </div>
        <ReactECharts option={routeOption} style={{ height: 390 }} />
        <p className="signal-note">Catatan distribusi menggambarkan program fasilitasi, bukan seluruh perdagangan pangan antardaerah.</p>
      </article>
    </div>
  );
}

function ProfilePanel({ signals, provinces }) {
  const sortedNames = [...provinces].sort((a, b) => a.display_name.localeCompare(b.display_name, "id"));
  const [provinceKey, setProvinceKey] = useState(
    [...provinces].sort((a, b) => b.stress_index - a.stress_index)[0]?.province || "",
  );
  const province = provinces.find((item) => item.province === provinceKey);
  const mix = signals.consumption_mix.filter((item) => item.province === provinceKey);
  const risk = signals.socioeconomic_risk.find((item) => item.province === provinceKey);
  const pieOption = {
    textStyle: chartText,
    tooltip: {
      ...tooltip,
      trigger: "item",
      formatter: ({ name, value, percent }) => `<b>${name}</b><br/>${formatNumber(value)} • ${formatNumber(percent)}%`,
    },
    legend: {
      type: "scroll",
      orient: "vertical",
      right: 8,
      top: "center",
      textStyle: { fontSize: 12 },
    },
    series: [{
      type: "pie",
      radius: ["44%", "72%"],
      center: ["36%", "52%"],
      avoidLabelOverlap: true,
      label: { show: false },
      itemStyle: { borderColor: "#fff", borderWidth: 3, borderRadius: 6 },
      data: mix.map((item, index) => ({
        name: item.food_group,
        value: item.consumption,
        itemStyle: {
          color: [palette.orange, palette.gold, palette.teal, "#4f6570", "#9BC6C8", "#FF9B73", "#C8D6D3", "#6B8E91"][index],
        },
      })),
    }],
  };
  const riskValues = risk
    ? Object.entries(socioeconomicLabels).map(([key, label]) => ({
        key,
        label,
        value: risk[key],
      })).sort((a, b) => a.value - b.value)
    : [];
  const riskOption = {
    textStyle: chartText,
    grid: { left: 190, right: 30, top: 12, bottom: 35 },
    tooltip: {
      ...tooltip,
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (items) => `<b>${items[0].name}</b><br/>Nilai risiko relatif: ${formatNumber(items[0].value, 2)}`,
    },
    xAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "rgba(48,56,65,.09)" } },
    },
    yAxis: {
      type: "category",
      data: riskValues.map((item) => item.label),
      axisLabel: { fontSize: 12, width: 180, overflow: "truncate" },
    },
    series: [{
      type: "bar",
      data: riskValues.map((item) => item.value),
      barMaxWidth: 16,
      itemStyle: { color: palette.teal, borderRadius: [0, 7, 7, 0] },
    }],
  };

  return (
    <div className="signals-panel profile-panel">
      <div className="profile-selector">
        <div>
          <span>Province diagnostic / Diagnostik provinsi</span>
          <h3>Profil pangan yang menjelaskan skor</h3>
        </div>
        <select value={provinceKey} onChange={(event) => setProvinceKey(event.target.value)}>
          {sortedNames.map((item) => <option key={item.province} value={item.province}>{item.display_name}</option>)}
        </select>
      </div>

      <div className="profile-signal-kpis">
        <SignalCard icon={Activity} label="Food Stress" value={formatNumber(province?.stress_index)} detail={`Peringkat nasional #${province?.rank}`} tone="orange" />
        <SignalCard icon={Scale} label="PoU" value={`${formatNumber(province?.pou_pct)}%`} detail={`${formatCompact(province?.undernourished_population)} penduduk terdampak`} />
        <SignalCard icon={Utensils} label="Skor PPH" value={formatNumber(province?.pph_score)} detail="Benchmark kualitas konsumsi" tone="gold" />
        <SignalCard icon={ShieldCheck} label="SKPG Desember" value={formatNumber(province?.skpg_composite, 0)} detail="Sinyal resmi bulanan, di luar formula" />
      </div>

      <article className="signal-chart-card consumption-card">
        <div className="signal-card-heading">
          <div>
            <span>Consumption structure / Struktur konsumsi</span>
            <h3>Komposisi kelompok pangan</h3>
          </div>
          <span className="not-formula">Dominan: {province?.dominant_food_group}</span>
        </div>
        <ReactECharts option={pieOption} style={{ height: 390 }} />
      </article>

      <article className="signal-chart-card vulnerability-card">
        <div className="signal-card-heading">
          <div>
            <span>Structural context / Konteks struktural</span>
            <h3>Karakteristik sosial ekonomi dan kewilayahan</h3>
          </div>
          <span className="not-formula">Data 2024</span>
        </div>
        <ReactECharts option={riskOption} style={{ height: 390 }} />
        <p className="signal-note">Nilai merupakan ukuran risiko relatif dari sumber Bapanas. Kemiskinan tidak ditambahkan lagi ke indeks karena sudah digunakan dalam pilar akses.</p>
      </article>
    </div>
  );
}

export function SignalsSection({ signals, provinces }) {
  const [activePanel, setActivePanel] = useState("validation");
  return (
    <div className="signals-workspace">
      <div className="signals-overview">
        <SignalCard icon={Scale} label="Validasi PoU" value={formatNumber(signals.benchmarks.pou.pearson, 3)} detail="Hubungan positif yang kuat dengan Food Stress" tone="orange" />
        <SignalCard icon={Utensils} label="Validasi PPH" value={formatNumber(Math.abs(signals.benchmarks.pph.pearson), 3)} detail="Hubungan terbalik yang kuat dengan kualitas konsumsi" />
        <SignalCard icon={Network} label="Distribusi tercatat" value={formatCompact(signals.coverage.distribution_volume_kg)} detail="Kilogram dalam program fasilitasi 2025" tone="gold" />
        <SignalCard icon={Database} label="Profil lengkap" value={`${signals.coverage.province_profiles}/38`} detail="PoU, PPH, SKPG, dan struktur konsumsi tersedia" />
      </div>
      <div className="signals-tabs" role="tablist" aria-label="Pilih kelompok sinyal">
        <button role="tab" aria-selected={activePanel === "validation"} className={activePanel === "validation" ? "active" : ""} onClick={() => setActivePanel("validation")}>
          <Activity /><span><b>Validasi dan SKPG</b><small>Outcome dan peringatan bulanan</small></span>
        </button>
        <button role="tab" aria-selected={activePanel === "supply"} className={activePanel === "supply" ? "active" : ""} onClick={() => setActivePanel("supply")}>
          <Network /><span><b>Rantai pasok</b><small>Harga produsen dan distribusi</small></span>
        </button>
        <button role="tab" aria-selected={activePanel === "profile"} className={activePanel === "profile" ? "active" : ""} onClick={() => setActivePanel("profile")}>
          <Utensils /><span><b>Profil pangan</b><small>Konsumsi dan konteks wilayah</small></span>
        </button>
      </div>
      {activePanel === "validation" && <ValidationPanel signals={signals} provinces={provinces} />}
      {activePanel === "supply" && <SupplyPanel signals={signals} />}
      {activePanel === "profile" && <ProfilePanel signals={signals} provinces={provinces} />}
    </div>
  );
}

export function DataRegistry({ registry, antiOverlap }) {
  return (
    <article className="data-registry vivid-card">
      <div className="registry-heading">
        <div>
          <span>Data lineage / Jejak penggunaan data</span>
          <h3>Setiap dataset memiliki satu peran yang jelas</h3>
        </div>
        <span className="registry-count">{registry.length} sumber terpetakan</span>
      </div>
      <div className="registry-grid">
        {registry.map((item) => (
          <details key={item.dataset} className={item.included_in_index ? "index-input" : "external-input"}>
            <summary>
              <b>{item.dataset}</b>
              <em>{item.included_in_index ? "Masuk indeks" : "Di luar formula"}</em>
            </summary>
            <div className="registry-body">
            <p>{item.placement}</p>
            <span>{item.period} • {item.coverage}</span>
            <small>{item.missing_policy}</small>
            </div>
          </details>
        ))}
      </div>
      <div className="overlap-policy">
        <ShieldCheck />
        <div>
          <b>Proteksi terhadap penghitungan ganda</b>
          <p>{antiOverlap.join(" ")}</p>
        </div>
      </div>
    </article>
  );
}
