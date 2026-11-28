import { NextResponse } from "next/server";

export function apiError(message: string, status = 400, detail?: string) {
  return NextResponse.json(
    { error: message, detail: detail?.slice(0, 500) },
    { status }
  );
}

export function apiSuccess<T extends object>(data: T) {
  return NextResponse.json({ ok: true, ...data });
}