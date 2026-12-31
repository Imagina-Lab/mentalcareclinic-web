import { manejarWebhook, metodoNoPermitidoWebhook } from "../server/donaciones/manejar.mjs";

export async function POST(request: Request) {
  return manejarWebhook(request);
}

export async function GET() {
  return metodoNoPermitidoWebhook();
}

export async function PUT() {
  return metodoNoPermitidoWebhook();
}

export async function PATCH() {
  return metodoNoPermitidoWebhook();
}

export async function DELETE() {
  return metodoNoPermitidoWebhook();
}

export async function HEAD() {
  return metodoNoPermitidoWebhook();
}

export async function OPTIONS() {
  return metodoNoPermitidoWebhook();
}
