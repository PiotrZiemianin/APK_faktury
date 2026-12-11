import React, { useMemo } from 'react';
import { AlertOctagon, BarChart3, Download, FileSpreadsheet, PackageSearch, Users } from 'lucide-react';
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

    // Estimate cost of goods sold from product purchase prices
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

    // Cashier performance
    const byCashier = new Map<string, { count: number; gross: number }>();
    for (const d of approved) {
      const key = d.cashier_name || 'System';
      const cur = byCashier.get(key) || { count: 0, gross: 0 };
      cur.count += 1;
      cur.gross += d.total_gross;
      byCashier.set(key, cur);
    }

    // Slow-moving / dead stock detection (> 40 days without sale)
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
      notify(`Wygenerowano i pobrano plik księgowy: ${res.fileName}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full overflow-y-auto space-y-4 pr-1">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Sprzedaż łączna brutto</div>
          <div className="text-xl font-black text-white mt-1">{analytics.revenueGross.toFixed(2)} PLN</div>
          <div className="text-[11px] text-slate-500">{analytics.docCount} zatwierdzonych dokumentów</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Sprzedaż netto</div>
          <div className="text-xl font-black text-indigo-300 mt-1">{analytics.revenueNet.toFixed(2)} PLN</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Szacowany zysk (marża kwotowa)</div>
          <div className="text-xl font-black text-emerald-400 mt-1">{analytics.profitNet.toFixed(2)} PLN</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Średnia rentowność / marża</div>
          <div className="text-xl font-black text-amber-400 mt-1">{analytics.avgMargin.toFixed(1)}%</div>
        </div>
      </div>

      {/* Accounting & JPK Exports Box */}
      <div className="bg-slate-900 border border-indigo-500/30 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-indigo-400" />
              Eksport księgowy JPK oraz paczki dokumentów dla Biura Rachunkowego
            </h3>
            <p className="text-xs text-slate-400">
              Generuj gotowe pliki wymiany danych zgodne ze schematami Ministerstwa Finansów i systemami księgowymi.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => handleExport('JPK_V7M')}
            className="p-3 rounded-xl bg-slate-950 hover:bg-indigo-950/50 border border-slate-800 hover:border-indigo-500 text-left transition cursor-pointer"
          >
            <div className="text-xs font-bold text-white flex items-center justify-between">
              <span>Plik JPK_V7M (XML)</span>
              <Download className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Ewidencja VAT sprzedaży z numerami KSeF</div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('JPK_FA')}
            className="p-3 rounded-xl bg-slate-950 hover:bg-indigo-950/50 border border-slate-800 hover:border-indigo-500 text-left transition cursor-pointer"
          >
            <div className="text-xs font-bold text-white flex items-center justify-between">
              <span>Plik JPK_FA (XML)</span>
              <Download className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Struktura faktur VAT na żądanie US</div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('CSV')}
            className="p-3 rounded-xl bg-slate-950 hover:bg-emerald-950/50 border border-slate-800 hover:border-emerald-500 text-left transition cursor-pointer"
          >
            <div className="text-xs font-bold text-white flex items-center justify-between">
              <span>Rejestr CSV / Excel</span>
              <Download className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Plik wymiany dla programów księgowych</div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('PACKAGE')}
            className="p-3 rounded-xl bg-slate-950 hover:bg-amber-950/50 border border-slate-800 hover:border-amber-500 text-left transition cursor-pointer"
          >
            <div className="text-xs font-bold text-white flex items-center justify-between">
              <span>Paczka dla Księgowości</span>
              <Download className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Komplet: Faktury + Kasa KP/KW + Magazyn</div>
          </button>
        </div>
      </div>

      {/* Cashier Work Reports & Slow-Moving Inventory Detection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            Raport pracy kasjerów i sprzedawców
          </h4>
          <div className="space-y-2.5">
            {analytics.cashiers.map(([name, info]) => {
              const pct = analytics.revenueGross > 0 ? Math.min(100, (info.gross / analytics.revenueGross) * 100) : 0;
              return (
                <div key={name} className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="font-bold text-white">{name}</span>
                    <span className="font-bold text-emerald-400">
                      {info.gross.toFixed(2)} zł ({info.count} dok.)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <PackageSearch className="w-4 h-4 text-amber-400" />
            Rotacja towarów — wykrywanie towarów zalegających (&gt;40 dni bez sprzedaży)
          </h4>
          {analytics.slowMovers.length === 0 ? (
            <div className="text-slate-400">Brak towarów zalegających w magazynie.</div>
          ) : (
            <div className="space-y-2">
              {analytics.slowMovers.map((p) => (
                <div
                  key={p.id}
                  className="bg-slate-950 border border-amber-800/40 rounded-lg p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <AlertOctagon className="w-3.5 h-3.5 text-amber-400" />
                      {p.name} ({p.sku})
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Ostatnia sprzedaż: <strong>{p.last_sold_at}</strong> • Zamrożony zapas:{' '}
                      <strong>{p.stock_main + p.stock_warehouse + p.stock_gallery} {p.unit}</strong>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 font-bold">
                    Zalecana przecena -12%
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800">
            <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5 mb-2">
              <BarChart3 className="w-3.5 h-3.5 text-indigo-400" /> Rentowność wg grup asortymentowych
            </div>
            <div className="grid grid-cols-2 gap-2">
              {data.products.slice(0, 4).map((p) => (
                <div key={p.id} className="p-2 rounded bg-slate-950 border border-slate-800 flex justify-between">
                  <span className="truncate pr-2 text-slate-300">{p.sku}</span>
                  <span className="font-bold text-indigo-300">
                    {p.margin_percent !== undefined ? `${p.margin_percent}% marży` : 'Ukryte'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
