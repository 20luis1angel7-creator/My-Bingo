import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { SharedRoomGame } from "@/features/multiplayer/shared-room-game";

export const metadata: Metadata = {
  title: "Sala compartida · Bingo Web",
  robots: { index: false, follow: false },
};
export default async function SharedPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return (
    <>
      <Header />
      <main className="px-4 py-8 sm:px-6 lg:px-8">
        <Link
          href="/salas"
          className="text-sm font-semibold text-primary hover:underline"
        >
          ← Volver a mis salas
        </Link>
        <SharedRoomGame key={roomId} id={roomId} />
      </main>
      <Footer />
    </>
  );
}
