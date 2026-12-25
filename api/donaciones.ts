import { manejarDonaciones, metodoNoPermitidoDonaciones } from "../server/donaciones/manejar.mjs";

export async function GET(request: Request) {
  return manejarDonaciones(request);
}

export async function POST(request: Request) {
  return manejarDonaciones(request);
}

export async function PUT() {
  return metodoNoPermitidoDonaciones();
}

export async function PATCH() {
  return metodoNoPermitidoDonaciones();
}

export async function DELETE() {
  return metodoNoPermitidoDonaciones();
}

export async function HEAD() {
  return metodoNoPermitidoDonaciones();
}

export async function OPTIONS() {
  return metodoNoPermitidoDonaciones();
}
