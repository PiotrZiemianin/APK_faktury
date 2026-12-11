import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Mic,
  MicOff,
  Send,
  Sparkles,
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
      text: 'Cześć! Jestem wbudowanym Asystentem AI FaktuFlow. Możesz sterować programem głosem lub tekstem, tworzyć szkice faktur i zamówień (zawsze wymagające Twojego zatwierdzenia), prognozować zatowarowanie oraz generować opisy produktów.',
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
        notify(`Utworzono szkic AI ${res.createdDraft} — zatwierdź go na liście dokumentów.`, 'info');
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
      // Fallback simulation if system microphone/WebSpeech isn't active
      const demoVoice = 'Prognoza zatowarowania przed weekendem';
      setInput(demoVoice);
      notify('Symulacja komendy głosowej (brak mikrofonu WebSpeech w środowisku): wstawiono polecenie.', 'info');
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
      <aside className="w-96 bg-slate-900 border-l border-slate-800 flex flex-col h-full shrink-0 shadow-2xl">
        <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-950 to-slate-900">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">Asystent AI FaktuFlow</div>
              <div className="text-[10px] text-indigo-300">Sterowanie tekstem i głosem (PL)</div>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Active Anomalies Banner */}
        {insights.anomalies.length > 0 && (
          <div className="p-2.5 bg-amber-950/30 border-b border-amber-800/40 space-y-1">
            <div className="text-[10px] font-bold uppercase text-amber-300 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> Alerty AI ({insights.anomalies.length})
            </div>
            <div className="text-[11px] text-amber-100">{insights.anomalies[0].title}</div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl whitespace-pre-line leading-relaxed ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white ml-8'
                  : 'bg-slate-950 border border-slate-800 text-slate-200 mr-4'
              }`}
            >
              {m.text}
            </div>
          ))}
          {busy && <div className="text-xs text-indigo-400 animate-pulse">Asystent AI analizuje dane firmy...</div>}
        </div>

        {/* Quick prompts */}
        <div className="px-3 py-2 border-t border-slate-800/80 flex flex-wrap gap-1">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => sendPrompt(qp)}
              className="text-[10px] px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-indigo-300 text-left cursor-pointer"
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Input + Voice */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt();
          }}
          className="p-3 border-t border-slate-800 flex gap-1.5"
        >
          <button
            type="button"
            onClick={toggleVoiceCommand}
            title="Sterowanie głosowe"
            className={`p-2.5 rounded-xl border cursor-pointer ${
              listening
                ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Wydaj polecenie w prostym języku..."
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    );
  }

  /* FULL SECTION 7 VIEW */
  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0">
      {/* Left 5 cols: Natural Language Command Center */}
      <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
        <div className="p-3.5 border-b border-slate-800 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-400" />
          <span className="text-xs font-bold text-white">
            Konwersacyjny Asystent Operacyjny (Tekst i Głos)
          </span>
        </div>
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl whitespace-pre-line leading-relaxed ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white ml-8'
                  : 'bg-slate-950 border border-slate-800 text-slate-200 mr-4'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => sendPrompt(qp)}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-indigo-300 cursor-pointer"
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
            className="flex gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceCommand}
              className={`px-3 py-2 rounded-xl border cursor-pointer flex items-center gap-1 text-xs font-semibold ${
                listening ? 'bg-rose-600 border-rose-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'
              }`}
            >
              <Mic className="w-4 h-4" /> Głos
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Np. Wystaw szkic faktury dla Instal-Tech na 3 szlifierki Makita..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              Wyślij
            </button>
          </form>
        </div>
      </div>

      {/* Right 7 cols: Forecasting, Anomalies, Price Recommendations & E-Commerce Product Copy Generator */}
      <div className="lg:col-span-7 overflow-y-auto space-y-3 pr-1 text-xs">
        {/* Anomalies */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            Wykryte anomalie i dokumenty wymagające zatwierdzenia człowieka
          </h4>
          {insights.anomalies.map((a, i) => (
            <div key={i} className="p-3 rounded-xl bg-slate-950 border border-amber-800/40">
              <div className="font-bold text-amber-300">{a.title}</div>
              <div className="text-slate-400 mt-0.5">{a.detail}</div>
            </div>
          ))}
        </div>

        {/* Weekend / Seasonal Stock Forecast */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            Prognozowanie zatowarowania przed weekendem i sezonem
          </h4>
          <div className="space-y-2">
            {insights.forecast.map((f, i) => (
              <div
                key={i}
                className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-white">
                    {f.name} ({f.sku})
                  </div>
                  <div className="text-slate-400">
                    Stan łączny: {f.currentTotal} szt. (minimum: {f.minStock}) • {f.reason}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold shrink-0">
                  Zamów +{f.suggestedOrderQty} szt.
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Price Recommendations */}
        {insights.priceRecs.length > 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
            <h4 className="text-sm font-bold text-white">Rekomendacje cenowe AI (optymalizacja marży i rotacji)</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {insights.priceRecs.map((pr, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                  <div className="font-bold text-white truncate">{pr.name}</div>
                  <div className="text-slate-400">
                    Obecnie: {pr.currentNet} zł netto → Sugerowana:{' '}
                    <strong className="text-indigo-300">{pr.suggestedNet} zł netto</strong>
                  </div>
                  <div className="text-[11px] text-emerald-400">{pr.action}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* E-commerce Product Description Generator */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-indigo-400" />
            Generator opisów produktów do internetu (sklep online / Allegro)
          </h4>
          <div className="flex gap-2">
            <select
              value={selectedProdForCopy}
              onChange={(e) => setSelectedProdForCopy(Number(e.target.value))}
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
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
                notify('Wygenerowano i zapisano opis produktu do internetu!', 'success');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
            >
              Generuj i zapisz opis
            </button>
          </div>
          {generatedCopy && (
            <div className="p-3 rounded-xl bg-slate-950 border border-indigo-500/40 text-slate-200 leading-relaxed">
              {generatedCopy}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
