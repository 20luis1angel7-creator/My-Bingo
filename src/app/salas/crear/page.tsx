import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { CreateRoom } from "@/features/game/components/create-room";

export const metadata: Metadata = { title: "Crear sala · Bingo Web" };

export default function CreateRoomPage() {
  return (
    <>
      <Header />
      <main className="page-container min-h-[65vh] py-10">
        <Link
          href="/salas"
          className="text-sm font-semibold text-primary hover:underline"
        >
          ← Volver a mis salas
        </Link>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
          Crea tu sala
        </h1>
        <p className="mb-8 mt-3 text-muted-foreground">
          Elige un nombre y el tipo de partida para empezar.
        </p>
        <CreateRoom />
      </main>
      <Footer />
    </>
  );
}
