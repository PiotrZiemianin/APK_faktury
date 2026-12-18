import React, { useMemo } from 'react';
import { BarChart3, Download, FileSpreadsheet, PackageSearch, Users } from 'lucide-react';
import { api, downloadTextFile } from '../api';
import { BootstrapData } from '../types';

interface Props {
  data: BootstrapData;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ReportsSection: React.FC<Props> = ({ data, notify }) => {
  const analytics = useMemo(() => {
    const approved = data.documents.filter(
      (d) => d.status === 'APPROVED' && ['FV', 'PA', 'FZAL', 'FKOR', 'FCYK'].includes(d.doc_type)
    );
    const revenueNet = approved.reduce((s, d) => s + d.total_net, 0);
    const revenueGross = approved.reduce((s, d) => s + d.total_gross, 0);

    const skuCost = new Map<string, number>();
    data.products.forEach((p) => skuCost.set(p.sku, p.purchase_price_net ?? p.sale_price_net * 0.72));

    let totalCost = 0;
    for (const d of approved) {
      for (const it of d.items) {
        totalCost += Number(it.qty) * (skuCost.get(it.sku) ?? Number(it.priceNet) * 0.72);
      }
    }
    const profitNet = revenueNet - totalCost;
    const avgMargin = revenueNet > 0 ? (profitNet / revenueNet) * 100 : 0;

    const byCashier = new Map<string, { count: number; gross: number }>();
    for (const d of approved) {
      const key = d.cashier_name || 'System';
      const cur = byCashier.get(key) || { count: 0, gross: 0 };
      cur.count += 1;
      cur.gross += d.total_gross;
      byCashier.set(key, cur);
    }

    const slowMovers = data.products.filter(
      (p) => p.category !== 'Usługi' && p.last_sold_at && p.last_sold_at < '2026-11-01'
    );

    return {
      revenueNet,
      revenueGross,
      profitNet,
      avgMargin,
      cashiers: Array.from(byCashier.entries()),
      slowMovers,
      docCount: approved.length,
    };
  }, [data.documents, data.products]);

  const handleExport = async (type: 'JPK_V7M' | 'JPK_FA' | 'CSV' | 'PACKAGE') => {
    try {
      const res = await api.exportAccountingFile(type);
      downloadTextFile(res.fileName, res.content, res.mimeType);
      notify(`Zapisano plik eksportu księgowego: ${res.fileName}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full overflow-y-auto space-y-2.5 pr-1">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div className="erp-panel p-3">
          <div className="text-[11px] text-[#475569]">Obrót brutto ogółem</div>
          <div className="text-lg font-black text-[#1e242b]">{analytics.revenueGross.toFixed(2)} PLN</div>
          <div className="text-[11px] text-[#64748b]">{analytics.docCount} zatwierdzonych dokumentów</div>
        </div>
        <div className="erp-panel p-3">
          <div className="text-[11px] text-[#475569]">Sprzedaż netto</div>
          <div className="text-lg font-black text-[#1d467d]">{analytics.revenueNet.toFixed(2)} PLN</div>
        </div>
        <div className="erp-panel p-3">
          <div className="text-[11px] text-[#475569]">Zrealizowana marża (zysk netto)</div>
          <div className="text-lg font-black text-[#1f5932]">{analytics.profitNet.toFixed(2)} PLN</div>
        </div>
        <div className="erp-panel p-3">
          <div className="text-[11px] text-[#475569]">Średnia rentowność sprzedaży</div>
          <div className="text-lg font-black text-[#784b08]">{analytics.avgMargin.toFixed(1)}%</div>
        </div>
      </div>

      {/* Accounting & JPK Exports */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center gap-1.5">
          <FileSpreadsheet className="w-4 h-4 text-[#1d467d]" />
          Generowanie plików JPK oraz eksport wymiany danych dla Biura Rachunkowego
        </div>
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => handleExport('JPK_V7M')}
            className="p-3 bg-[#f8fafc] hover:bg-[#edf3fb] border border-[#b8c2cf] hover:border-[#1d467d] rounded-[2px] text-left cursor-pointer"
          >
            <div className="text-xs font-bold text-[#1d467d] flex items-center justify-between">
              <span>JPK_V7M (XML)</span>
              <Download className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-[#475569] mt-1">Miesięczna ewidencja VAT z numerami KSeF</div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('JPK_FA')}
            className="p-3 bg-[#f8fafc] hover:bg-[#edf3fb] border border-[#b8c2cf] hover:border-[#1d467d] rounded-[2px] text-left cursor-pointer"
          >
            <div className="text-xs font-bold text-[#1d467d] flex items-center justify-between">
              <span>JPK_FA (XML)</span>
              <Download className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-[#475569] mt-1">Struktura faktur VAT na żądanie US</div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('CSV')}
            className="p-3 bg-[#f8fafc] hover:bg-[#edf3fb] border border-[#b8c2cf] hover:border-[#1d467d] rounded-[2px] text-left cursor-pointer"
          >
            <div className="text-xs font-bold text-[#1f5932] flex items-center justify-between">
              <span>Arkusz CSV / Excel</span>
              <Download className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-[#475569] mt-1">Zestawienie tabelaryczne dla księgowości</div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('PACKAGE')}
            className="p-3 bg-[#f8fafc] hover:bg-[#edf3fb] border border-[#b8c2cf] hover:border-[#1d467d] rounded-[2px] text-left cursor-pointer"
          >
            <div className="text-xs font-bold text-[#784b08] flex items-center justify-between">
              <span>Paczka Księgowa (JSON)</span>
              <Download className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-[#475569] mt-1">Komplet: Faktury + Kasa KP/KW + Magazyn</div>
          </button>
        </div>
      </div>

      {/* Cashier Work & Dead Stock Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#1d467d]" /> Zestawienie obrotów wg operatorów i kasjerów
          </div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Operator / Kasjer</th>
                <th className="text-right">Liczba dok.</th>
                <th className="text-right">Obrót brutto</th>
                <th className="w-28">Udział</th>
              </tr>
            </thead>
            <tbody>
              {analytics.cashiers.map(([name, info]) => {
                const pct = analytics.revenueGross > 0 ? Math.min(100, (info.gross / analytics.revenueGross) * 100) : 0;
                return (
                  <tr key={name}>
                    <td className="font-semibold">{name}</td>
                    <td className="text-right">{info.count}</td>
                    <td className="text-right font-bold">{info.gross.toFixed(2)} zł</td>
                    <td>
                      <div className="w-full h-2.5 bg-[#e1e6ed] border border-[#c5ccd6]">
                        <div className="h-full bg-[#1d467d]" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center gap-1.5">
            <PackageSearch className="w-3.5 h-3.5 text-[#784b08]" /> Analiza rotacji — towary zalegające (&gt;40 dni bez sprzedaży)
          </div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Nazwa towaru</th>
                <th>Ostatni ruch</th>
                <th className="text-right">Zapas</th>
                <th>Zalecenie</th>
              </tr>
            </thead>
            <tbody>
              {analytics.slowMovers.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono font-bold">{p.sku}</td>
                  <td>{p.name}</td>
                  <td>{p.last_sold_at}</td>
                  <td className="text-right font-bold">
                    {p.stock_main + p.stock_warehouse + p.stock_gallery} {p.unit}
                  </td>
                  <td>
                    <span className="erp-badge-warn">Przecena -12%</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="p-2.5 border-t border-[#c5ccd6] bg-[#f8fafc] text-xs">
            <div className="font-bold text-[#1e293b] flex items-center gap-1 mb-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-[#1d467d]" /> Marże jednostkowe głównych indeksów:
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {data.products.slice(0, 4).map((p) => (
                <div key={p.id} className="px-2 py-1 bg-white border border-[#cbd3de] flex justify-between">
                  <span className="font-mono">{p.sku}</span>
                  <strong className="text-[#1d467d]">
                    {p.margin_percent !== undefined ? `${p.margin_percent}%` : 'Ukryte'}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
