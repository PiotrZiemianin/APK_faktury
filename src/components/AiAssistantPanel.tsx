import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Cpu,
  Mic,
  MicOff,
  Send,
  Settings2,
  Trash2,
  TrendingUp,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  callExternalLlmWithErpContext,
  LlmConfig,
  processSmartLocalAi,
  SmartAiAction,
  SmartAiContext,
} from '../smartAiEngine';
import { BootstrapData, SectionId, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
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

const LLM_STORAGE_KEY = 'faktuflow_llm_config_v1';

const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'LOCAL_NLU',
  apiKey: '',
  model: 'gemini-2.5-flash',
  endpoint: 'http://127.0.0.1:11434',
};

const EXAMPLE_HINTS = [
  'Ile mamy szlifierek Makita i gdzie leżą?',
  'Jakie saldo i rabat ma Budimex?',
  'Zrób szkic faktury dla Instal-Tech na 2 szlifierki i 4 piany Soudal',
  'Policz marżę: zakup 180 netto, sprzedaż 260 netto',
  'Kto nam zalega z płatnościami?',
  'Przesuń 3 sztuki Makita z magazynu na sklep',
];

export const AiAssistantPanel: React.FC<Props> = ({
  data,
  user,
  mode,
  onClose,
  onNavigate,
  onRefresh,
  notify,
}) => {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text:
        `Dzień dobry, ${user.full_name.split(' ')[0]}! Pracuję na żywej bazie podmiotu ${data.company.name}.\n` +
        `Możesz pytać mnie własnymi słowami o dowolny towar, ceny, stany w oddziałach, zadłużenie klientów, wyliczenia marży/VAT albo zlecać operacje (wielopozycyjne szkice faktur/proform, przesunięcia MM, parowanie przelewów, opisy produktów).`,
    },
  ]);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showLlmModal, setShowLlmModal] = useState(false);
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(() => {
    try {
      const saved = localStorage.getItem(LLM_STORAGE_KEY);
      return saved ? { ...DEFAULT_LLM_CONFIG, ...JSON.parse(saved) } : DEFAULT_LLM_CONFIG;
    } catch {
      return DEFAULT_LLM_CONFIG;
    }
  });

  const [insights, setInsights] = useState<{
    forecast: any[];
    priceRecs: any[];
    anomalies: any[];
  }>({ forecast: [], priceRecs: [], anomalies: [] });
  const [selectedProdForCopy, setSelectedProdForCopy] = useState<number>(data.products[0]?.id || 1);
  const [generatedCopy, setGeneratedCopy] = useState<string>('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .getAiInsights()
      .then((res) => setInsights(res))
      .catch(() => {});
  }, [data.documents.length, data.products.length]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  const executeErpAction = async (action?: SmartAiAction): Promise<string> => {
    if (!action) return '';
    switch (action.type) {
      case 'CREATE_DRAFT': {
        const res = await api.createDocument(action.payload);
        await onRefresh();
        notify(`Utworzono szkic ${res.document.doc_number} (wymaga zatwierdzenia człowieka).`, 'info');
        return `\n\n[Zapisano w bazie jako: **${res.document.doc_number}**, kwota brutto: **${res.document.total_gross.toFixed(2)} PLN**]`;
      }
      case 'AUTO_PAIR_BANK': {
        const res = await api.autoPairBankTransfers();
        await onRefresh();
        return res.pairedCount > 0
          ? `\n\n[Sparowano automatycznie **${res.pairedCount}** przelewów bankowych i rozliczono faktury: ${res.paired.map((p: any) => p.invoice).join(', ')}]`
          : `\n\n[Brak oczekujących niesparowanych przelewów pasujących do otwartych faktur.]`;
      }
      case 'FLUSH_KSEF': {
        const res = await api.flushKsefQueue();
        await onRefresh();
        return `\n\n[Wysłano do KSeF **${res.sentCount}** faktur z kolejki Offline24 i pobrano poświadczenia UPO.]`;
      }
      case 'IMPORT_KSEF_PZ': {
        const res = await api.createPzFromKsefIncoming(action.payload.id);
        await onRefresh();
        return `\n\n[Zarejestrowano przyjęcie magazynowe **${res.pzNumber}** i zwiększono stany w Magazynie Centralnym.]`;
      }
      case 'CREATE_MM_TRANSFER': {
        const res = await api.createWarehouseDoc(action.payload);
        await onRefresh();
        return `\n\n[Zatwierdzono dokument magazynowy **${res.docNumber}** i zaktualizowano stany oddziałów.]`;
      }
      case 'UPDATE_PRODUCT_DESC': {
        const res = await api.generateProductDescription(action.payload.productId);
        await onRefresh();
        return `\n\n[Zapisano nowy opis w bazie]: *"${res.description}"*`;
      }
      default:
        return '';
    }
  };

  const sendPrompt = async (promptText?: string) => {
    const q = (promptText ?? input).trim();
    if (!q) return;
    const nextHistory = [...messages, { role: 'user' as const, text: q }];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);

    const ctx: SmartAiContext = {
      companyName: data.company.name,
      companyNip: data.company.nip,
      offlineMode: data.settings.offline_mode === 'true',
      userRole: user.role,
      userName: user.full_name,
      products: data.products,
      contractors: data.contractors,
      documents: data.documents,
      financeOps: data.financeOps,
      ksefIncoming: data.ksefIncoming,
      history: messages,
    };

    try {
      const useExternal =
        llmConfig.provider !== 'LOCAL_NLU' &&
        (llmConfig.provider === 'OLLAMA' || llmConfig.apiKey.trim().length > 5);

      const result = useExternal
        ? await callExternalLlmWithErpContext(q, ctx, llmConfig)
        : processSmartLocalAi(q, ctx);

      let actionSuffix = '';
      if (result.action) {
        actionSuffix = await executeErpAction(result.action);
      }

      setMessages((prev) => [...prev, { role: 'assistant', text: result.reply + actionSuffix }]);

      if (result.navigateTo) {
        onNavigate(result.navigateTo);
      }
    } catch (err: any) {
      // Graceful fallback to local smart NLU if external API key fails
      const fallback = processSmartLocalAi(q, ctx);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `*(Uwaga: połączenie z zewnętrznym API ${llmConfig.provider} zwróciło błąd: ${err.message} — odpowiadam za pomocą wbudowanego silnika NLU)*\n\n${fallback.reply}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceCommand = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      const demoVoice = 'Ile mamy szlifierek Makita i jaka jest jej cena?';
      setInput(demoVoice);
      notify('Brak mikrofonu WebSpeech — wstawiono przykładowe zapytanie głosowe.', 'info');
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

  const saveLlmSettings = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(llmConfig));
    setShowLlmModal(false);
    notify(
      llmConfig.provider === 'LOCAL_NLU'
        ? 'Aktywowano zaawansowany lokalny silnik NLU FaktuFlow (bez klucza API).'
        : `Zapisano połączenie z modelem zewnętrznym: ${llmConfig.provider} (${llmConfig.model}).`,
      'success'
    );
  };

  const engineBadgeLabel =
    llmConfig.provider === 'LOCAL_NLU'
      ? 'Silnik: Lokalny NLU + Baza SQLite'
      : `Silnik: ${llmConfig.provider} (${llmConfig.model})`;

  const renderLlmModal = () =>
    showLlmModal && (
      <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
        <form
          onSubmit={saveLlmSettings}
          className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden text-xs"
        >
          <div className="bg-[#1d467d] text-white px-4 py-2 font-bold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Cpu className="w-4 h-4" /> Konfiguracja silnika Asystenta AI
            </span>
            <button type="button" onClick={() => setShowLlmModal(false)} className="cursor-pointer">
              ✕
            </button>
          </div>
          <div className="p-4 space-y-3">
            <div className="p-2.5 bg-[#f4f6f9] border border-[#cbd3de] text-[#334155]">
              Domyślnie FaktuFlow używa <strong>wbudowanego polskiego silnika NLU</strong> (działa offline bez klucza, rozumie odmianę słów, pamięta kontekst rozmowy i wykonuje operacje na bazie). Opcjonalnie możesz podłączyć zewnętrzny model LLM:
            </div>

            <div>
              <label className="block font-semibold mb-1">Wybór dostawcy modelu AI:</label>
              <select
                value={llmConfig.provider}
                onChange={(e) => {
                  const p = e.target.value as LlmConfig['provider'];
                  const defaultModel =
                    p === 'GEMINI'
                      ? 'gemini-2.5-flash'
                      : p === 'OPENAI'
                      ? 'gpt-4o-mini'
                      : p === 'OLLAMA'
                      ? 'llama3.2'
                      : 'local-nlu-v2';
                  setLlmConfig({ ...llmConfig, provider: p, model: defaultModel });
                }}
                className="erp-input w-full"
              >
                <option value="LOCAL_NLU">Wbudowany Silnik NLU FaktuFlow (Offline, bez klucza API)</option>
                <option value="GEMINI">Google Gemini API (np. darmowy klucz z Google AI Studio)</option>
                <option value="OPENAI">OpenAI API (GPT-4o / GPT-4o-mini)</option>
                <option value="OLLAMA">Lokalna Ollama na komputerze (http://127.0.0.1:11434)</option>
              </select>
            </div>

            {llmConfig.provider !== 'LOCAL_NLU' && (
              <>
                {llmConfig.provider !== 'OLLAMA' ? (
                  <div>
                    <label className="block font-semibold mb-1">Klucz API ({llmConfig.provider}):</label>
                    <input
                      type="password"
                      value={llmConfig.apiKey}
                      onChange={(e) => setLlmConfig({ ...llmConfig, apiKey: e.target.value })}
                      placeholder={llmConfig.provider === 'GEMINI' ? 'AIzaSy...' : 'sk-...'}
                      className="erp-input w-full font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold mb-1">Adres lokalnego serwera Ollama:</label>
                    <input
                      type="text"
                      value={llmConfig.endpoint || 'http://127.0.0.1:11434'}
                      onChange={(e) => setLlmConfig({ ...llmConfig, endpoint: e.target.value })}
                      className="erp-input w-full font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold mb-1">Nazwa modelu:</label>
                  <input
                    type="text"
                    value={llmConfig.model}
                    onChange={(e) => setLlmConfig({ ...llmConfig, model: e.target.value })}
                    className="erp-input w-full font-mono"
                  />
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e1e6ed]">
              <button type="button" onClick={() => setShowLlmModal(false)} className="erp-btn">
                Anuluj
              </button>
              <button type="submit" className="erp-btn-primary">
                Zapisz ustawienia AI
              </button>
            </div>
          </div>
        </form>
      </div>
    );

  if (mode === 'DRAWER') {
    return (
      <aside className="w-96 bg-[#f5f7fa] border-l border-[#b8c2cf] flex flex-col h-full shrink-0">
        <div className="px-3 py-2 bg-[#1d467d] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-4 h-4 shrink-0" />
            <div className="truncate">
              <div className="text-xs font-bold">Panel Asystenta AI [F9]</div>
              <div className="text-[10px] text-[#c8daf2] truncate">{engineBadgeLabel}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowLlmModal(true)}
              title="Ustawienia silnika AI (Lokalny NLU / Gemini / OpenAI / Ollama)"
              className="p-1 hover:bg-[#153561] rounded-[2px] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    role: 'assistant',
                    text: 'Wyczyszczono historię rozmowy. Zadaj dowolne pytanie o towary, klientów, płatności lub dokumenty.',
                  },
                ])
              }
              title="Wyczyść rozmowę"
              className="p-1 hover:bg-[#153561] rounded-[2px] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            {onClose && (
              <button type="button" onClick={onClose} className="p-1 hover:bg-[#153561] rounded-[2px] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {insights.anomalies.length > 0 && (
          <div className="p-2 bg-[#fdf3e1] border-b border-[#dfc088] text-[#5c3904] text-[11px]">
            <div className="font-bold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Alert z bazy ({insights.anomalies.length}):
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
                  : 'bg-[#f8fafc] border-[#cbd3de] text-[#1e242b] mr-3'
              }`}
            >
              {m.text}
            </div>
          ))}
          {busy && <div className="text-xs text-[#1d467d]">Przetwarzanie zapytania na danych firmy...</div>}
          <div ref={chatEndRef} />
        </div>

        <div className="p-2 bg-[#f5f7fa] border-t border-[#cbd3de]">
          <div className="text-[10px] text-[#64748b] mb-1">Przykłady (lub wpisz dowolne własne pytanie poniżej):</div>
          <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
            {EXAMPLE_HINTS.slice(0, 4).map((qp) => (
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
            placeholder="Zadaj dowolne pytanie o bazę lub wydaj polecenie..."
            className="erp-input flex-1"
          />
          <button type="submit" className="erp-btn-primary">
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        {renderLlmModal()}
      </aside>
    );
  }

  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-2 min-h-0">
      <div className="lg:col-span-6 erp-panel flex flex-col overflow-hidden">
        <div className="erp-panel-header flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-[#1d467d]" /> Konwersacyjny Asystent ERP ({engineBadgeLabel})
          </span>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setShowLlmModal(true)} className="erp-btn !py-0.5 !px-2 !text-[11px]">
              <Settings2 className="w-3.5 h-3.5 text-[#1d467d]" /> Silnik AI / Klucz API
            </button>
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    role: 'assistant',
                    text: 'Rozpoczęto nową sesję rozmowy. O co chcesz zapytać w bazie firmy?',
                  },
                ])
              }
              className="erp-btn !py-0.5 !px-2 !text-[11px]"
            >
              Wyczyść czat
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs bg-white">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded-[2px] whitespace-pre-line leading-relaxed border ${
                m.role === 'user'
                  ? 'bg-[#e8eff8] border-[#9cb6db] text-[#0d2547] ml-8'
                  : 'bg-[#f8fafc] border-[#cbd3de] text-[#1e242b] mr-4'
              }`}
            >
              {m.text}
            </div>
          ))}
          {busy && <div className="text-xs text-[#1d467d]">Analizowanie zapytania...</div>}
          <div ref={chatEndRef} />
        </div>

        <div className="p-2.5 bg-[#f5f7fa] border-t border-[#b8c2cf] space-y-2">
          <div className="flex flex-wrap gap-1">
            {EXAMPLE_HINTS.map((qp) => (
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
              placeholder="Pytaj swobodnie, np. 'Ile kosztuje Zebra?', 'A jaki mamy jej stan?', 'Sparuj przelewy'..."
              className="erp-input flex-1"
            />
            <button type="submit" className="erp-btn-primary">
              Wyślij
            </button>
          </form>
        </div>
      </div>

      <div className="lg:col-span-6 overflow-y-auto space-y-2 pr-1 text-xs">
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

      {renderLlmModal()}
    </div>
  );
};
