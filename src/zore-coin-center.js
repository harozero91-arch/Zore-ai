const money = value => new Intl.NumberFormat("id-ID").format(Number(value || 0));
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[char]));

const categoryNames = {
  office: "Perabot kantor",
  facility: "Fasilitas",
  technology: "Teknologi",
  expansion: "Ekspansi",
  cosmetic: "Kustomisasi"
};

export async function mountZoreCoinCenter({ supabase, root, employeeProfiles = [], onNotice = () => {} }) {
  if (!root || !supabase) return;
  root.innerHTML = `
    <div class="zcc-shell">
      <div class="zcc-heading">
        <div><span class="zcc-eyebrow">ZORE WORLD ECONOMY</span><h2>ZORE Coin Center</h2><p>Kas bersama perusahaan, reward karyawan, dan pengembangan kantor.</p></div>
        <span class="zcc-model">HYBRID · SHARED TREASURY</span>
      </div>
      <div class="zcc-balances" aria-live="polite">
        <article class="zcc-balance zcc-balance-main"><span>Kas perusahaan tersedia</span><strong data-zcc-treasury>—</strong><small>Koin untuk pembelian bersama</small></article>
        <article class="zcc-balance"><span>Total reward karyawan</span><strong data-zcc-rewards>—</strong><small>Reward personal tetap tercatat</small></article>
        <article class="zcc-balance"><span>Total digunakan</span><strong data-zcc-spent>—</strong><small>Belanja dari kas perusahaan</small></article>
      </div>
      <div class="zcc-tabs" role="tablist" aria-label="Coin Center">
        <button type="button" class="active" data-zcc-tab="shop">Toko perusahaan</button>
        <button type="button" data-zcc-tab="inventory">Inventaris</button>
        <button type="button" data-zcc-tab="history">Riwayat</button>
      </div>
      <p class="zcc-feedback" data-zcc-feedback role="status"></p>
      <div data-zcc-panel="shop"><div class="zcc-section-title"><div><h3>Pengembangan perusahaan</h3><p>Setiap pembelian tercatat dan mengurangi kas bersama secara atomik.</p></div></div><div class="zcc-shop-grid" data-zcc-shop><p class="zcc-loading">Memuat katalog…</p></div></div>
      <div data-zcc-panel="inventory" hidden><div class="zcc-section-title"><div><h3>Inventaris perusahaan</h3><p>Barang yang sudah dibeli dan metadata aset 3D-nya.</p></div></div><div class="zcc-inventory-list" data-zcc-inventory></div></div>
      <div data-zcc-panel="history" hidden><div class="zcc-section-title"><div><h3>Riwayat transaksi</h3><p>Reward tugas dan penggunaan kas perusahaan.</p></div></div><div class="zcc-history-list" data-zcc-history></div></div>
      <p class="zcc-note">Koin diperoleh dari hasil kerja yang disetujui dan tersimpan. Gerakan karakter, animasi, atau aktivitas palsu tidak menghasilkan koin.</p>
    </div>`;

  const styleId = "zore-coin-center-styles";
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      .zcc-shell{margin:26px 0;padding:clamp(16px,3vw,26px);border:1px solid #1b5269;border-radius:22px;background:linear-gradient(145deg,#071727,#0b1b30 58%,#101b3c);color:#edf7ff;box-shadow:0 18px 48px #0003}
      .zcc-heading,.zcc-section-title{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}
      .zcc-eyebrow{font-size:10px;letter-spacing:.2em;font-weight:900;color:#4bd1df}.zcc-heading h2{margin:6px 0;font-size:clamp(22px,4vw,30px)}.zcc-heading p,.zcc-section-title p{margin:0;color:#a8bfd1;line-height:1.5;font-size:13px}
      .zcc-model{padding:8px 11px;border:1px solid #2a7188;border-radius:99px;color:#8be7f0;font-size:10px;font-weight:900;letter-spacing:.08em}
      .zcc-balances{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:20px 0}
      .zcc-balance{min-width:0;padding:16px;border:1px solid #29445c;border-radius:15px;background:#0b2035}.zcc-balance span,.zcc-balance small{display:block;color:#a9bfd0;font-size:12px}.zcc-balance strong{display:block;margin:9px 0;font-size:clamp(22px,4vw,30px);color:#f4fbff;overflow-wrap:anywhere}.zcc-balance-main{background:linear-gradient(135deg,#0d3b50,#102b4a);border-color:#287d91}.zcc-balance-main strong{color:#72e4ed}
      .zcc-tabs{display:flex;gap:8px;overflow-x:auto;padding:4px 0 14px;border-bottom:1px solid #29445c}.zcc-tabs button{white-space:nowrap;border:1px solid #35536b;border-radius:10px;padding:10px 14px;background:#10253b;color:#c9d8e5;font-weight:750;cursor:pointer}.zcc-tabs button.active{background:#0e7490;border-color:#2dd4bf;color:white}
      .zcc-section-title{margin:18px 0 14px}.zcc-section-title h3{margin:0 0 4px;font-size:17px}
      .zcc-shop-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.zcc-item{padding:15px;border:1px solid #29465d;border-radius:15px;background:linear-gradient(155deg,#102941,#0c1d31);display:flex;flex-direction:column;min-width:0}.zcc-item-icon{font-size:25px;margin-bottom:10px}.zcc-item small{color:#72d6e3;font-weight:800}.zcc-item h4{margin:5px 0;font-size:15px}.zcc-item p{margin:0 0 14px;color:#a9bdcf;font-size:12px;line-height:1.5;flex:1}.zcc-price{font-size:18px;font-weight:900;margin:0 0 12px;color:#f4d47a}.zcc-buy{border:0;border-radius:10px;padding:11px 12px;background:linear-gradient(100deg,#0b88a8,#2458b8);color:white;font-weight:850;cursor:pointer}.zcc-buy:disabled{opacity:.45;cursor:not-allowed}
      .zcc-inventory-list,.zcc-history-list{display:grid;gap:9px}.zcc-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid #29465d;border-radius:12px;background:#0c2034}.zcc-row strong{display:block;font-size:13px}.zcc-row small{display:block;color:#9eb5c8;margin-top:3px;font-size:11px}.zcc-row em{font-style:normal;color:#8be7f0;font-size:12px;white-space:nowrap}.zcc-feedback{min-height:18px;margin:10px 0;color:#8be7f0;font-size:12px}.zcc-feedback.error{color:#ff9c9c}.zcc-note{margin:18px 0 0;padding-top:14px;border-top:1px solid #29445c;color:#91aabe;font-size:11px;line-height:1.6}.zcc-loading,.zcc-empty{color:#9eb5c8;font-size:13px;padding:12px 0}
      @media(max-width:700px){.zcc-balances{grid-template-columns:1fr 1fr}.zcc-balance-main{grid-column:1/-1}.zcc-shop-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.zcc-model{font-size:9px}}
      @media(max-width:420px){.zcc-shop-grid{grid-template-columns:1fr}.zcc-row{align-items:flex-start;flex-direction:column}.zcc-row em{white-space:normal}}
    `;
    document.head.appendChild(style);
  }

  let catalog = [], ledger = [], purchases = [];
  const el = selector => root.querySelector(selector);
  const setFeedback = (message, isError = false) => {
    const node = el("[data-zcc-feedback]");
    node.textContent = message || "";
    node.classList.toggle("error", isError);
  };
  const itemIcon = category => ({office:"🪑",facility:"🏢",technology:"🖥️",expansion:"🏗️",cosmetic:"✨"}[category] || "◆");

  async function load() {
    const [catalogResult, ledgerResult, purchaseResult] = await Promise.all([
      supabase.from("zore_coin_catalog").select("item_code,category,item_name,description,price,asset_key,placement_zone").eq("active", true).order("price"),
      supabase.from("zore_coin_ledger").select("id,task_id,employee_idx,entry_type,amount,metadata,created_at").order("created_at", {ascending:false}).limit(100),
      supabase.from("zore_coin_purchases").select("id,item_code,quantity,unit_price,total_price,status,created_at,metadata").order("created_at", {ascending:false}).limit(100)
    ]);
    const failure = catalogResult.error || ledgerResult.error || purchaseResult.error;
    if (failure) throw failure;
    catalog = catalogResult.data || [];
    ledger = ledgerResult.data || [];
    purchases = purchaseResult.data || [];
    render();
  }

  function render() {
    const companyEarned = ledger.filter(row => row.entry_type === "company_treasury").reduce((sum,row)=>sum+Number(row.amount||0),0);
    const employeeRewards = ledger.filter(row => ["employee_reward","quality_bonus"].includes(row.entry_type)).reduce((sum,row)=>sum+Number(row.amount||0),0);
    const spent = purchases.filter(row=>row.status==="purchased").reduce((sum,row)=>sum+Number(row.total_price||0),0);
    const available = companyEarned - spent;
    el("[data-zcc-treasury]").textContent = money(available) + " ZC";
    el("[data-zcc-rewards]").textContent = money(employeeRewards) + " ZC";
    el("[data-zcc-spent]").textContent = money(spent) + " ZC";

    el("[data-zcc-shop]").innerHTML = catalog.map(item => {
      const affordable = available >= Number(item.price);
      return `<article class="zcc-item">
        <span class="zcc-item-icon">${itemIcon(item.category)}</span>
        <small>${escapeHtml(categoryNames[item.category] || item.category)}</small>
        <h4>${escapeHtml(item.item_name)}</h4>
        <p>${escapeHtml(item.description)}</p>
        <strong class="zcc-price">${money(item.price)} ZC</strong>
        <button class="zcc-buy" type="button" data-zcc-buy="${escapeHtml(item.item_code)}" ${affordable ? "" : "disabled"}>${affordable ? "Beli dengan kas bersama" : "Koin belum cukup"}</button>
      </article>`;
    }).join("") || '<p class="zcc-empty">Katalog belum tersedia.</p>';

    const owned = new Map();
    for (const purchase of purchases.filter(row=>row.status==="purchased")) {
      const item = catalog.find(entry=>entry.item_code===purchase.item_code);
      const key = purchase.item_code;
      const current = owned.get(key) || {name:item?.item_name || key,quantity:0,asset:item?.asset_key || purchase.metadata?.asset_key,zone:item?.placement_zone || purchase.metadata?.placement_zone};
      current.quantity += Number(purchase.quantity||1);
      owned.set(key,current);
    }
    el("[data-zcc-inventory]").innerHTML = [...owned.entries()].map(([key,item]) =>
      `<div class="zcc-row"><div><strong>${escapeHtml(item.name)} × ${item.quantity}</strong><small>Asset: ${escapeHtml(item.asset || "belum dipetakan")} · Zona: ${escapeHtml(item.zone || "belum ditentukan")}</small></div><em>Dimiliki</em></div>`
    ).join("") || '<p class="zcc-empty">Belum ada barang yang dibeli. Barang akan tercatat di sini setelah transaksi berhasil.</p>';

    const employeeName = idx => employeeProfiles.find(employee=>Number(employee.idx)===Number(idx))?.name || (idx == null ? "Kas perusahaan" : "Karyawan " + idx);
    const rewardRows = ledger.map(row=>({
      time:row.created_at,
      title:row.entry_type==="company_treasury" ? "Reward masuk · kas perusahaan" : (row.entry_type==="quality_bonus" ? "Bonus kualitas · "+employeeName(row.employee_idx) : "Reward pekerjaan · "+employeeName(row.employee_idx)),
      amount:"+"+money(row.amount)+" ZC"
    }));
    const purchaseRows = purchases.filter(row=>row.status==="purchased").map(row=>({
      time:row.created_at,
      title:"Pembelian · "+(catalog.find(item=>item.item_code===row.item_code)?.item_name || row.item_code)+" × "+row.quantity,
      amount:"−"+money(row.total_price)+" ZC"
    }));
    const history = [...rewardRows,...purchaseRows].sort((a,b)=>new Date(b.time)-new Date(a.time)).slice(0,35);
    el("[data-zcc-history]").innerHTML = history.map(row=>
      `<div class="zcc-row"><div><strong>${escapeHtml(row.title)}</strong><small>${new Date(row.time).toLocaleString("id-ID")}</small></div><em>${row.amount}</em></div>`
    ).join("") || '<p class="zcc-empty">Belum ada transaksi.</p>';
  }

  root.addEventListener("click", async event => {
    const tab = event.target.closest("[data-zcc-tab]");
    if (tab && root.contains(tab)) {
      root.querySelectorAll("[data-zcc-tab]").forEach(button=>button.classList.toggle("active",button===tab));
      root.querySelectorAll("[data-zcc-panel]").forEach(panel=>panel.hidden=panel.dataset.zccPanel!==tab.dataset.zccTab);
      return;
    }
    const buy = event.target.closest("[data-zcc-buy]");
    if (!buy || !root.contains(buy)) return;
    const code = buy.dataset.zccBuy;
    const item = catalog.find(entry=>entry.item_code===code);
    if (!item) return;
    if (!window.confirm(`Gunakan ${money(item.price)} ZORE Coin dari kas bersama untuk membeli ${item.item_name}?`)) return;
    buy.disabled = true;
    buy.textContent = "Memproses transaksi…";
    setFeedback("");
    const {data,error} = await supabase.rpc("zore_coin_purchase",{p_item_code:code,p_quantity:1});
    if (error || !data?.ok) {
      const message = error?.message || "Transaksi tidak berhasil.";
      setFeedback(message.includes("INSUFFICIENT_COMPANY_COINS") ? "Saldo kas bersama tidak mencukupi. Selesaikan pekerjaan yang memenuhi syarat reward terlebih dahulu." : "Pembelian gagal: "+message,true);
      buy.disabled = false;
      buy.textContent = "Coba lagi";
      return;
    }
    try {
      await load();
      setFeedback("Pembelian berhasil. Barang masuk ke inventaris perusahaan; penempatan objek 3D mengikuti integrasi aset kantor.");
      onNotice("ZORE Coin: pembelian "+item.item_name+" berhasil dicatat.", "success");
    } catch (refreshError) {
      setFeedback("Pembelian berhasil, tetapi tampilan saldo gagal diperbarui: "+refreshError.message,true);
    }
  });

  try { await load(); }
  catch (error) {
    setFeedback("Coin Center gagal memuat data: "+(error?.message || "Kesalahan koneksi."),true);
    el("[data-zcc-shop]").innerHTML = '<p class="zcc-empty">Data Coin Center belum dapat dibaca. Periksa koneksi dan izin database.</p>';
  }
}
