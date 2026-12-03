'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useApiData } from '@/lib/useApiData';
import { ErrorState } from '@/components/shared/UIStates';
import EventForm from '@/components/organizer/EventForm';

export default function EditEventPage() {
  const { id } = useParams();
  const { data, error, isLoading, reload } = useApiData(`/api/organizer/events/${id}`);

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-8 shadow-xs max-w-4xl mx-auto space-y-3 animate-pulse" aria-busy="true">
        <div className="h-7 w-48 bg-pink-100/70 rounded-lg" />
        <div className="h-24 bg-pink-100/60 rounded-2xl" />
        <div className="h-40 bg-pink-100/60 rounded-2xl" />
      </div>
    );
  }

  if (error || !data?.event) {
    return (
      <div className="bg-white rounded-3xl p-8 shadow-xs max-w-4xl mx-auto space-y-4">
        <ErrorState message={error || 'Acara tidak ditemukan.'} onRetry={reload} />
        <Link href="/organizer/events" className="inline-block text-xs font-extrabold text-[#FF2E9A] hover:underline">
          Kembali ke daftar acara
        </Link>
      </div>
    );
  }

  if (!data.event.editable) {
    return (
      <div className="bg-white rounded-3xl p-8 shadow-xs max-w-4xl mx-auto space-y-4">
        <h1 className="text-xl font-extrabold text-[#FF2E9A]">Acara tidak bisa diedit</h1>
        <p className="text-sm text-gray-600">
          Acara &ldquo;{data.event.title}&rdquo; sudah tayang atau selesai, sehingga informasinya tidak bisa diubah lagi.
        </p>
        <Link href="/organizer/events" className="inline-block text-xs font-extrabold text-[#FF2E9A] hover:underline">
          Kembali ke daftar acara
        </Link>
      </div>
    );
  }

  return <EventForm mode="edit" eventId={id} initial={data.event} />;
}
