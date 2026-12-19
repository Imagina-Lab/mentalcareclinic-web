import { manejarChat, metodoNoPermitido } from "../server/chat/manejar.mjs";

export async function POST(request: Request) {
  return manejarChat(request);
}

export async function GET() {
  return metodoNoPermitido();
}

export async function PUT() {
  return metodoNoPermitido();
}

export async function PATCH() {
  return metodoNoPermitido();
}

export async function DELETE() {
  return metodoNoPermitido();
}

export async function HEAD() {
  return metodoNoPermitido();
}

export async function OPTIONS() {
  return metodoNoPermitido();
}
