"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  instruments,
  type ArincFrame,
  type Instrument,
} from "@/lib/arinc";

type Transmission = ArincFrame & {
  id: number;
  created_at: string;
};

type FrameResponse = {
  frame: ArincFrame;
  transmission: Transmission;
};

const initialValues = Object.fromEntries(
  instruments.map((instrument) => [instrument.id, instrument.initial]),
) as Record<Instrument["id"], number>;

const flightPhases = [
  { title: "Tierra / Taxeo", range: "0–40 kt", threshold: 40 },
  { title: "Despegue / Ascenso", range: "41–150 kt", threshold: 150 },
  { title: "Crucero", range: "> 150 kt", threshold: Infinity },
];

const sketch = `/*
  Simulador de recepción ARINC-429 para Arduino.
  La trama se recibe por Serial como 32 caracteres: bit 1 a bit 32.
  Para conectar un bus ARINC-429 real hace falta un transceptor dedicado.
*/
const byte WORD_LENGTH = 32;
char wordBuffer[WORD_LENGTH + 1];
byte bitCount = 0;

void setup() {
  Serial.begin(115200);
  Serial.println("Receptor de prueba ARINC-429 listo");
}

void loop() {
  while (Serial.available() > 0) {
    char incoming = Serial.read();
    if (incoming == '0' || incoming == '1') {
      wordBuffer[bitCount++] = incoming;
      if (bitCount == WORD_LENGTH) {
        wordBuffer[WORD_LENGTH] = '\\0';
        verifyAndForward();
        bitCount = 0;
      }
    } else if (incoming == '\\n' || incoming == '\\r') {
      bitCount = 0;
    }
  }
}

void verifyAndForward() {
  byte ones = 0;
  for (byte i = 0; i < WORD_LENGTH; i++) {
    if (wordBuffer[i] == '1') ones++;
  }

  if (ones % 2 == 1) {
    Serial.println("PARIDAD OK - retransmitiendo trama");
    // Conectar aquí la interfaz del transceptor ARINC-429.
    Serial.println(wordBuffer);
  } else {
    Serial.println("ERROR DE PARIDAD");
  }
}`;

function formatValue(value: number) {
  return new Intl.NumberFormat("es-AR").format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(value));
}

function GaugeIcon({ instrument }: { instrument: Instrument }) {
  const icon = {
    altimeter: "ALT",
    airspeed: "SPD",
    verticalSpeed: "V/S",
    heading: "HDG",
    pitch: "PIT",
    roll: "ROL",
  }[instrument.id];

  return (
    <div className="gauge-icon" aria-hidden="true">
      <span>{icon}</span>
      <i />
      <b />
    </div>
  );
}

function InstrumentCard({
  instrument,
  value,
  active,
  sending,
  onChange,
  onSend,
}: {
  instrument: Instrument;
  value: number;
  active: boolean;
  sending: boolean;
  onChange: (value: number) => void;
  onSend: () => void;
}) {
  return (
    <article className={`instrument-card${active ? " is-active" : ""}`}>
      <div className="instrument-card-top">
        <GaugeIcon instrument={instrument} />
        <div className="instrument-label">
          <span className="eyebrow">LABEL ARINC-429</span>
          <span className="label-number">{instrument.label}</span>
        </div>
        <span className={`live-indicator${active ? " live" : ""}`}>
          <i />
          {active ? "ACTIVO" : "ESPERA"}
        </span>
      </div>

      <h3>{instrument.name}</h3>
      <div className="instrument-reading">
        <label className="sr-only" htmlFor={`value-${instrument.id}`}>
          Valor de {instrument.name}
        </label>
        <input
          id={`value-${instrument.id}`}
          className="value-input"
          type="number"
          min={instrument.min}
          max={instrument.max}
          step={instrument.step}
          value={value}
          onChange={(event) => {
            const nextValue = Number(event.target.value);
            if (event.target.value !== "" && Number.isInteger(nextValue)) {
              onChange(Math.min(instrument.max, Math.max(instrument.min, nextValue)));
            }
          }}
        />
        <span>{instrument.unit}</span>
      </div>
      <input
        className="instrument-slider"
        type="range"
        aria-label={`${instrument.name}: ${value} ${instrument.unit}`}
        min={instrument.min}
        max={instrument.max}
        step={instrument.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <div className="range-labels">
        <span>{formatValue(instrument.min)}</span>
        <span>{formatValue(instrument.max)} {instrument.unit}</span>
      </div>
      <button className="transmit-button" type="button" onClick={onSend} disabled={sending}>
        <span className="transmit-symbol">↗</span>
        {sending ? "Transmitiendo…" : "Transmitir trama"}
      </button>
    </article>
  );
}

function FrameDisplay({ frame }: { frame: ArincFrame | null }) {
  const word = frame?.palabra_32bit ?? "—".repeat(32);
  const bitGroups = [
    { title: "LABEL · 1–8", start: 0, end: 8 },
    { title: "SDI · 9–10", start: 8, end: 10 },
    { title: "DATA · 11–29", start: 10, end: 29 },
    { title: "SSM · 30–31", start: 29, end: 31 },
    { title: "P · 32", start: 31, end: 32 },
  ];

  return (
    <div className="frame-display">
      <div className="frame-groups">
        {bitGroups.map((group) => (
          <div
            className="frame-group"
            key={group.title}
            style={{ flexGrow: group.end - group.start }}
          >
            <span>{group.title}</span>
            <code>{word.slice(group.start, group.end)}</code>
          </div>
        ))}
      </div>
      <div className="frame-footer">
        <span>32 BITS · ORDEN DE TRANSMISIÓN</span>
        <span>HEX <b>{frame?.hex_code ?? "--------"}</b></span>
      </div>
    </div>
  );
}

export default function Home() {
  const [values, setValues] = useState(initialValues);
  const [history, setHistory] = useState<Transmission[]>([]);
  const [latestFrame, setLatestFrame] = useState<ArincFrame | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [showSketch, setShowSketch] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchHistory = useCallback(
    () =>
      fetch("/api/arinc", { cache: "no-store" })
        .then(async (response) => {
          const data = (await response.json()) as {
            transmissions?: Transmission[];
            error?: string;
          };
          if (!response.ok) {
            throw new Error(data.error ?? "No se pudo cargar el historial.");
          }
          return data;
        })
        .then((data) => {
          setHistory(data.transmissions ?? []);
          setError("");
        })
        .catch((fetchError: unknown) => {
          setError(
            fetchError instanceof Error
              ? fetchError.message
              : "Error al cargar el historial.",
          );
        })
        .finally(() => setLoadingHistory(false)),
    [],
  );

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const speed = values.airspeed;
  const phaseIndex = speed <= 40 ? 0 : speed <= 150 ? 1 : 2;
  const activeInstrumentIds = useMemo(() => {
    if (phaseIndex === 0) return new Set<Instrument["id"]>(["heading"]);
    if (phaseIndex === 1) {
      return new Set<Instrument["id"]>([
        "airspeed",
        "altimeter",
        "verticalSpeed",
        "pitch",
        "roll",
      ]);
    }
    return new Set<Instrument["id"]>(instruments.map((instrument) => instrument.id));
  }, [phaseIndex]);

  async function transmit(instrument: Instrument) {
    setSendingId(instrument.id);
    setError("");
    try {
      const response = await fetch("/api/arinc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instrument: instrument.name,
          label_octal: instrument.label,
          valor: values[instrument.id],
        }),
      });
      const data = (await response.json()) as FrameResponse & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo transmitir.");
      setLatestFrame(data.frame);
      setHistory((current) => [data.transmission, ...current].slice(0, 15));
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Error al transmitir la trama.");
    } finally {
      setSendingId(null);
    }
  }

  async function copySketch() {
    try {
      await navigator.clipboard.writeText(sketch);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("No se pudo copiar. Seleccioná el código y copialo manualmente.");
    }
  }

  return (
    <main className="dashboard-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Banco de pruebas ARINC-429">
          <span className="brand-mark"><span>429</span></span>
          <span className="brand-copy">
            <b>FLIGHTDECK</b>
            <small>INSTRUMENT TEST SYSTEM</small>
          </span>
        </a>
        <div className="topbar-center">
          <span className="topbar-dot" />
          BANCO DE PRUEBAS
          <span className="topbar-divider">/</span>
          ARINC-429
        </div>
        <div className="topbar-status">
          <span className="status-led" />
          SISTEMA EN LÍNEA
          <span className="utc-clock">SIM · 429.0 kHz</span>
        </div>
      </header>

      <section className="dashboard-content">
        <div className="page-heading">
          <div>
            <div className="section-kicker"><span>01</span> CONTROL DE INSTRUMENTOS</div>
            <h1>Banco de pruebas <em>ARINC-429</em></h1>
            <p className="page-description">
              Simulador de datos de vuelo · Configurá parámetros y transmití tramas a la placa de prueba.
            </p>
          </div>
          <button className="code-button" type="button" onClick={() => setShowSketch(true)}>
            <span className="code-brackets">&lt;/&gt;</span>
            Código Arduino
            <span className="external-arrow">↗</span>
          </button>
        </div>

        <section className="phase-panel" aria-label="Fase de vuelo según velocidad">
          <div className="phase-speed">
            <span className="eyebrow">VELOCIDAD INDICADA</span>
            <div><strong>{formatValue(speed)}</strong><span>kt</span></div>
          </div>
          <div className="phase-track">
            <div className="phase-track-line" />
            {flightPhases.map((phase, index) => (
              <div className={`phase-stop${phaseIndex === index ? " selected" : ""}`} key={phase.title}>
                <span className="phase-dot">{String(index + 1).padStart(2, "0")}</span>
                <span className="phase-name">{phase.title}</span>
                <span className="phase-range">{phase.range}</span>
              </div>
            ))}
          </div>
          <div className="phase-current">
            <span className="eyebrow">FASE ACTUAL</span>
            <strong>{flightPhases[phaseIndex].title}</strong>
            <small>{phaseIndex === 0 ? "1 INSTRUMENTO ACTIVO" : phaseIndex === 1 ? "5 INSTRUMENTOS ACTIVOS" : "6 INSTRUMENTOS ACTIVOS"}</small>
          </div>
        </section>

        <div className="section-title-row">
          <div>
            <div className="section-kicker"><span>02</span> PANEL DE INSTRUMENTOS</div>
            <h2>Parámetros de vuelo</h2>
          </div>
          <span className="unit-note"><i /> VALORES EN TIEMPO REAL</span>
        </div>

        <section className="instrument-grid" aria-label="Controles de instrumentos">
          {instruments.map((instrument) => (
            <InstrumentCard
              key={instrument.id}
              instrument={instrument}
              value={values[instrument.id]}
              active={activeInstrumentIds.has(instrument.id)}
              sending={sendingId === instrument.id}
              onChange={(value) =>
                setValues((current) => ({ ...current, [instrument.id]: value }))
              }
              onSend={() => void transmit(instrument)}
            />
          ))}
        </section>

        <div className="section-title-row stream-heading">
          <div>
            <div className="section-kicker"><span>03</span> BUS DE DATOS</div>
            <h2>Monitor de transmisión</h2>
          </div>
          <span className="bus-badge"><i /> CANAL A <b>·</b> 100 kbps</span>
        </div>

        <section className="monitor-grid">
          <article className="monitor-panel frame-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">TRAMA ARINC-429</span>
                <h3>Palabra de 32 bits</h3>
              </div>
              <span className="bit-count">32 BIT</span>
            </div>
            <FrameDisplay frame={latestFrame} />
            {latestFrame ? (
              <div className="frame-meta">
                <span>INSTRUMENTO <b>{latestFrame.instrumento}</b></span>
                <span>LABEL <b>{latestFrame.label_octal}</b></span>
                <span>VALOR <b>{formatValue(latestFrame.valor)} {instruments.find((item) => item.name === latestFrame.instrumento)?.unit}</b></span>
              </div>
            ) : (
              <p className="empty-frame">Transmití una trama desde cualquiera de los instrumentos.</p>
            )}
          </article>

          <article className="monitor-panel arduino-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">HARDWARE · SIMULACIÓN</span>
                <h3>Placa Arduino</h3>
              </div>
              <span className="arduino-chip"><i /> SERIAL</span>
            </div>
            <div className="arduino-device">
              <div className="arduino-board">
                <span className="board-usb" />
                <span className="board-chip">ATmega<br />328P</span>
                <span className="board-pin pin-one" />
                <span className="board-pin pin-two" />
                <span className="board-pin pin-three" />
                <span className="board-pin pin-four" />
                <span className="board-led" />
                <span className="board-label">ARDUINO UNO</span>
              </div>
              <div className="board-wire"><span /><i /></div>
              <div className="receiver-device">
                <span className="receiver-icon">⌁</span>
                <b>CIRCUITO</b>
                <small>ARINC BUS</small>
              </div>
            </div>
            <div className={`parity-status${latestFrame ? " parity-ok" : ""}`}>
              <span>{latestFrame ? "✓" : "!"}</span>
              <div>
                <b>{latestFrame ? "PARIDAD OK" : "EN ESPERA DE TRAMA"}</b>
                <small>
                  {latestFrame
                    ? "PARIDAD OK - RETRANSMITIENDO A CIRCUITO ELECTRÓNICO Y EQUIPO REAL"
                    : "La placa verificará la paridad impar al recibir datos."}
                </small>
              </div>
            </div>
            <p className="hardware-note">
              Simulación de recepción. Para conectar equipos reales, se requiere un transceptor ARINC-429 compatible.
            </p>
          </article>
        </section>

        {error && (
          <div className="error-banner" role="alert">
            <span>!</span>{error}
            <button type="button" onClick={() => setError("")} aria-label="Cerrar error">×</button>
          </div>
        )}

        <section className="history-section">
          <div className="section-title-row history-title-row">
            <div>
              <div className="section-kicker"><span>04</span> REGISTRO PERSISTENTE</div>
              <h2>Historial de transmisiones</h2>
            </div>
            <button
              className="refresh-button"
              type="button"
              onClick={() => {
                setLoadingHistory(true);
                void fetchHistory();
              }}
              disabled={loadingHistory}
            >
              <span className={loadingHistory ? "refresh-icon spinning" : "refresh-icon"}>↻</span>
              Actualizar
            </button>
          </div>
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>HORA</th>
                  <th>INSTRUMENTO</th>
                  <th>LABEL</th>
                  <th>VALOR</th>
                  <th>PALABRA · 32 BIT</th>
                  <th>HEX</th>
                  <th>ESTADO ARDUINO</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr>
                    <td className="history-empty" colSpan={7}>
                      {loadingHistory ? "Consultando PostgreSQL…" : "Todavía no hay transmisiones registradas."}
                    </td>
                  </tr>
                ) : history.map((row) => (
                  <tr key={row.id}>
                    <td className="time-cell">{formatDate(row.created_at)}</td>
                    <td className="instrument-cell">{row.instrumento}</td>
                    <td><span className="table-label">{row.label_octal}</span></td>
                    <td>{formatValue(Number(row.valor))} {instruments.find((item) => item.name === row.instrumento)?.unit}</td>
                    <td><code className="word-cell">{row.palabra_32bit}</code></td>
                    <td><code className="hex-cell">{row.hex_code}</code></td>
                    <td>
                      <span className={`table-status${row.estado_arduino === "PARIDAD OK" ? "" : " table-status-error"}`}>
                        <i /> {row.estado_arduino}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="history-footer">
            <span>POSTGRESQL <b>·</b> transmisiones_arinc</span>
            <span>{history.length} / 15 REGISTROS RECIENTES</span>
          </div>
        </section>
      </section>

      <footer className="app-footer">
        <span>FLIGHTDECK <b>·</b> ARINC-429 TEST SYSTEM</span>
        <span>SISTEMA DE SIMULACIÓN <b>·</b> NO CONECTADO A EQUIPO DE VUELO</span>
      </footer>

      {showSketch && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowSketch(false);
        }}>
          <section className="sketch-modal" role="dialog" aria-modal="true" aria-labelledby="sketch-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">FIRMWARE DE PRUEBA</span>
                <h2 id="sketch-title">Simulador Arduino <code>.ino</code></h2>
              </div>
              <button type="button" className="modal-close" onClick={() => setShowSketch(false)} aria-label="Cerrar">×</button>
            </div>
            <p className="modal-description">
              Recibe 32 bits por puerto serie, valida la paridad impar y reporta el resultado. Requiere un transceptor dedicado para un bus ARINC-429 real.
            </p>
            <pre className="sketch-code"><code>{sketch}</code></pre>
            <div className="modal-actions">
              <span>ARDUINO IDE · 115200 BAUD</span>
              <button type="button" className="copy-button" onClick={() => void copySketch()}>
                {copied ? "✓ Copiado" : "Copiar código"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
