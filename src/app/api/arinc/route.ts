import { neon } from "@neondatabase/serverless";
import { encodeArincFrame, instruments } from "@/lib/arinc";

async function getDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Falta configurar DATABASE_URL.");
  }

  const sql = neon(databaseUrl);
  await sql`
    CREATE TABLE IF NOT EXISTS transmisiones_arinc (
      id SERIAL PRIMARY KEY,
      instrumento VARCHAR(50),
      label_octal VARCHAR(10),
      valor NUMERIC,
      palabra_32bit VARCHAR(32),
      hex_code VARCHAR(10),
      estado_arduino VARCHAR(50),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `;
  return sql;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET() {
  try {
    const sql = await getDatabase();
    const transmissions = await sql`
      SELECT id, instrumento, label_octal, valor, palabra_32bit, hex_code,
             estado_arduino, created_at
      FROM transmisiones_arinc
      ORDER BY created_at DESC, id DESC
      LIMIT 15
    `;
    return Response.json({ transmissions });
  } catch (error) {
    console.error("No se pudo consultar el historial ARINC-429:", error);
    return Response.json(
      { error: "No se pudo consultar el historial. Verificá DATABASE_URL y la conexión a PostgreSQL." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo debe ser JSON válido." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Se esperaba un objeto con instrumento, label_octal y valor." }, { status: 400 });
  }

  const instrument = instruments.find(
    (candidate) =>
      candidate.name === body.instrument &&
      candidate.label === body.label_octal,
  );
  const value = body.valor;
  if (!instrument || typeof value !== "number" || !Number.isInteger(value)) {
    return Response.json({ error: "Instrumento, label octal o valor inválido." }, { status: 400 });
  }
  if (value < instrument.min || value > instrument.max) {
    return Response.json(
      { error: `El valor debe estar entre ${instrument.min} y ${instrument.max} ${instrument.unit}.` },
      { status: 400 },
    );
  }

  const frame = encodeArincFrame(instrument, value);
  const parityIsOdd = [...frame.palabra_32bit].filter((bit) => bit === "1").length % 2 === 1;
  const arduinoStatus = parityIsOdd ? "PARIDAD OK" : "ERROR DE PARIDAD";

  try {
    const sql = await getDatabase();
    const [transmission] = await sql`
      INSERT INTO transmisiones_arinc (
        instrumento, label_octal, valor, palabra_32bit, hex_code, estado_arduino
      )
      VALUES (
        ${frame.instrumento}, ${frame.label_octal}, ${frame.valor},
        ${frame.palabra_32bit}, ${frame.hex_code}, ${arduinoStatus}
      )
      RETURNING id, instrumento, label_octal, valor, palabra_32bit, hex_code,
                estado_arduino, created_at
    `;

    return Response.json({
      frame: {
        ...frame,
        estado_arduino: parityIsOdd
          ? "PARIDAD OK - RETRANSMITIENDO A CIRCUITO ELECTRÓNICO Y EQUIPO REAL"
          : "ERROR DE PARIDAD",
      },
      transmission,
    });
  } catch (error) {
    console.error("No se pudo guardar la transmisión ARINC-429:", error);
    return Response.json(
      { error: "No se pudo guardar la transmisión. Verificá DATABASE_URL y la conexión a PostgreSQL." },
      { status: 500 },
    );
  }
}
