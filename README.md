# Banco de Pruebas ARINC-429

Panel de simulación de instrumentos aeronáuticos construido con Next.js App Router. Las tramas y el historial se almacenan en PostgreSQL mediante `@neondatabase/serverless`.

## Configuración

1. Instalar dependencias con `npm install`.
2. Definir `DATABASE_URL` con la cadena de conexión PostgreSQL de Neon, por ejemplo en `.env.local`:

   ```env
   DATABASE_URL=postgresql://usuario:contraseña@host/base?sslmode=require
   ```

3. Iniciar el entorno de desarrollo con `npm run dev`.

La API crea `transmisiones_arinc` automáticamente antes de cada lectura o escritura. En producción, configurar `DATABASE_URL` en las variables de entorno del despliegue. El rol de la base debe poder crear la tabla la primera vez.

## API

- `GET /api/arinc`: devuelve hasta las 15 transmisiones más recientes.
- `POST /api/arinc`: recibe `{ "instrument": "Altímetro", "label_octal": "203", "valor": 12500 }`, valida instrumento, label y rango, codifica la palabra, la guarda y devuelve la trama.

La palabra se representa en orden de transmisión bit 1 a bit 32: label octal con los bits invertidos, SDI `00`, dato entero con signo en complemento a dos de 19 bits, SSM `11` y paridad impar. Los valores soportados por los instrumentos son enteros.

## Simulador Arduino

El sketch disponible desde **Código Arduino** recibe una cadena de 32 bits por puerto serie a 115200 baudios y verifica la paridad impar. El panel simula la retransmisión; conectar un equipo o bus ARINC-429 real requiere hardware transceptor dedicado y una interfaz eléctrica apropiada. No conectar pines Arduino directamente al bus.
