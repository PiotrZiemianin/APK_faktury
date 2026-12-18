import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Mic,
  MicOff,
  Send,
  TrendingUp,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { BootstrapData, SectionId } from '../types';

interface Props {
  data: BootstrapData;
  mode: 'DRAWER' | 'FULL';
  onClose?: () => void;
  onNavigate: (section: SectionId) => void;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface ChatMsg {
  role: 'assistant' | 'user';
  text: string;
}

const QUICK_PROMPTS = [
  'Wystaw szkic faktury dla Budimex na 4 wiertarki Bosch',
  'Prognoza zatowarowania przed weekendem',
  'Wykryj anomalie i przeterminowane płatności',
  'Otwórz stanowisko kasowe POS',
];

export const AiAssistantPanel: React.FC<Props> = ({
  data,
  mode,
  onClose,
  onNavigate,
  onRefresh,
  notify,
}) => {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: 'Asystent operacyjny FaktuFlow gotowy. Wydaj polecenie w języku naturalnym (np. utworzenie szkicu faktury wymagającego akceptacji człowieka, prognoza zatowarowania lub przejście do wybranego modułu).',
    },
  ]);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [insights, setInsights] = useState<{
    forecast: any[];
    priceRecs: any[];
    anomalies: any[];
  }>({ forecast: [], priceRecs: [], anomalies: [] });
  const [selectedProdForCopy, setSelectedProdForCopy] = useState<number>(data.products[0]?.id || 1);
  const [generatedCopy, setGeneratedCopy] = useState<string>('');

  useEffect(() => {
    api
      .getAiInsights()
      .then((res) => setInsights(res))
      .catch(() => {});
  }, [data.documents.length, data.products.length]);

  const sendPrompt = async (promptText?: string) => {
    const q = (promptText ?? input).trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');
    setBusy(true);
    try {
      const res = await api.sendAiPrompt(q);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply }]);
      if (res.createdDraft) {
        await onRefresh();
        notify(`Utworzono szkic AI ${res.createdDraft} (wymaga zatwierdzenia operatora).`, 'info');
      }
      if (res.navigateTo) {
        onNavigate(res.navigateTo as SectionId);
      }
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `Błąd: ${err.message}` }]);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceCommand = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      const demoVoice = 'Prognoza zatowarowania przed weekendem';
      setInput(demoVoice);
      notify('Wstawiono przykładową komendę głosową.', 'info');
      return;
    }
    if (listening) {
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'pl-PL';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev: any) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        setInput(transcript);
        sendPrompt(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  if (mode === 'DRAWER') {
    return (
      <aside className="w-96 bg-[#f5f7fa] border-l border-[#b8c2cf] flex flex-col h-full shrink-0">
        <div className="px-3 py-2 bg-[#1d467d] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4" />
            <div>
              <div className="text-xs font-bold">Panel Asystenta AI [F9]</div>
              <div className="text-[10px] text-[#c8daf2]">Sterowanie poleceniami tekstowymi i głosowymi</div>
            </div>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="text-white hover:opacity-80 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {insights.anomalies.length > 0 && (
          <div className="p-2 bg-[#fdf3e1] border-b border-[#dfc088] text-[#5c3904] text-[11px]">
            <div className="font-bold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Ostrzeżenia analityczne ({insights.anomalies.length}):
            </div>
            <div>{insights.anomalies[0].title}</div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs bg-white">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded-[2px] whitespace-pre-line leading-relaxed border ${
                m.role === 'user'
                  ? 'bg-[#e8eff8] border-[#9cb6db] text-[#0d2547] ml-6'
                  : 'bg-[#f8fafc] border-[#cbd3de] text-[#1e242b] mr-4'
              }`}
            >
              {m.text}
            </div>
          ))}
          {busy && <div className="text-xs text-[#1d467d]">Analizowanie bazy danych...</div>}
        </div>

        <div className="p-2 bg-[#f5f7fa] border-t border-[#cbd3de] flex flex-wrap gap-1">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => sendPrompt(qp)}
              className="erp-btn !py-0.5 !px-2 !text-[10px] text-left"
            >
              {qp}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt();
          }}
          className="p-2.5 bg-[#eef1f5] border-t border-[#b8c2cf] flex gap-1.5"
        >
          <button
            type="button"
            onClick={toggleVoiceCommand}
            title="Wprowadzanie głosowe"
            className={listening ? 'erp-btn-danger' : 'erp-btn'}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Wpisz polecenie..."
            className="erp-input flex-1"
          />
          <button type="submit" className="erp-btn-primary">
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </aside>
    );
  }

  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-2 min-h-0">
      <div className="lg:col-span-5 erp-panel flex flex-col overflow-hidden">
        <div className="erp-panel-header flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-[#1d467d]" /> Konsola poleceń języka naturalnego (Tekst i Głos)
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded-[2px] whitespace-pre-line leading-relaxed border ${
                m.role === 'user'
                  ? 'bg-[#e8eff8] border-[#9cb6db] text-[#0d2547] ml-6'
                  : 'bg-[#f8fafc] border-[#cbd3de] text-[#1e242b] mr-4'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
        <div className="p-2.5 bg-[#f5f7fa] border-t border-[#b8c2cf] space-y-2">
          <div className="flex flex-wrap gap-1">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => sendPrompt(qp)}
                className="erp-btn !py-0.5 !px-2 !text-[11px]"
              >
                {qp}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt();
            }}
            className="flex gap-1.5"
          >
            <button type="button" onClick={toggleVoiceCommand} className={listening ? 'erp-btn-danger' : 'erp-btn'}>
              <Mic className="w-3.5 h-3.5" /> Głos
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Np. Wystaw szkic faktury dla Instal-Tech na 3 szlifierki Makita..."
              className="erp-input flex-1"
            />
            <button type="submit" className="erp-btn-primary">
              Wykonaj
            </button>
          </form>
        </div>
      </div>

      <div className="lg:col-span-7 overflow-y-auto space-y-2 pr-1 text-xs">
        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-[#784b08]" /> Alerty o anomaliach i dokumenty do zatwierdzenia
          </div>
          <div className="p-3 space-y-2">
            {insights.anomalies.map((a, i) => (
              <div key={i} className="p-2.5 bg-[#fdf3e1] border border-[#dfc088] text-[#5c3904]">
                <div className="font-bold">{a.title}</div>
                <div className="mt-0.5">{a.detail}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[#1f5932]" /> Prognoza zatowarowania przed weekendem i sezonem
          </div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Asortyment</th>
                <th className="text-right">Stan łączny</th>
                <th className="text-right">Minimum</th>
                <th className="text-right">Sugerowane zamówienie</th>
              </tr>
            </thead>
            <tbody>
              {insights.forecast.map((f, i) => (
                <tr key={i}>
                  <td className="font-mono font-bold">{f.sku}</td>
                  <td>{f.name}</td>
                  <td className="text-right">{f.currentTotal} szt.</td>
                  <td className="text-right">{f.minStock} szt.</td>
                  <td className="text-right">
                    <span className="erp-badge-ok">Zamów +{f.suggestedOrderQty} szt.</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {insights.priceRecs.length > 0 && (
          <div className="erp-panel overflow-hidden">
            <div className="erp-panel-header">Rekomendacje cenowe (optymalizacja marży i rotacji)</div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Asortyment</th>
                  <th className="text-right">Cena obecna</th>
                  <th className="text-right">Cena sugerowana</th>
                  <th>Rekomendacja</th>
                </tr>
              </thead>
              <tbody>
                {insights.priceRecs.map((pr, i) => (
                  <tr key={i}>
                    <td className="font-semibold">{pr.name}</td>
                    <td className="text-right">{pr.currentNet} zł</td>
                    <td className="text-right font-bold text-[#1d467d]">{pr.suggestedNet} zł</td>
                    <td>{pr.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 text-[#1d467d]" /> Generator opisów produktów do sprzedaży internetowej
          </div>
          <div className="p-3 space-y-2">
            <div className="flex gap-2">
              <select
                value={selectedProdForCopy}
                onChange={(e) => setSelectedProdForCopy(Number(e.target.value))}
                className="erp-input flex-1"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.generateProductDescription(selectedProdForCopy);
                  setGeneratedCopy(res.description);
                  await onRefresh();
                  notify('Zapisano wygenerowany opis w kartotece towaru.', 'success');
                }}
                className="erp-btn-primary"
              >
                Generuj i zapisz opis
              </button>
            </div>
            {generatedCopy && (
              <div className="p-2.5 bg-[#f8fafc] border border-[#cbd3de] text-[#1e242b]">
                {generatedCopy}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
