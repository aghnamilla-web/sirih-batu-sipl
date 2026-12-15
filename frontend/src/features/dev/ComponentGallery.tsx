import { useState } from "react";
import {
  Badge, Button, Card, EmptyState, KelasBadge, Metric, PageHeader, Skeleton, SkeletonGroup, SkeletonText, Slider, Toggle, toast,
} from "@/components";
import { formatHa, formatNumber, formatShap } from "@/lib/format";

/**
 * Development only (/_komponen): every shared component in its states, for review.
 * Not part of the product routes; App.tsx registers it only when import.meta.env.DEV is true.
 * The figures here are sample values to show formatting, not model output.
 */
export default function ComponentGallery() {
  const [opacity, setOpacity] = useState(72);
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);

  return (
    <div className="page-container pb-16">
      <PageHeader title="Komponen bersama" lead="Pratinjau pengembangan. Nilai di halaman ini contoh format, bukan hasil model." />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Tombol" meta="Default, hover, fokus, tekan, nonaktif, memuat">
          <div className="flex flex-wrap gap-2">
            <Button>Jelajahi Peta</Button>
            <Button variant="secondary">Metodologi</Button>
            <Button variant="quiet">Reset</Button>
            <Button disabled>Nonaktif</Button>
            <Button loading>Simpan</Button>
            <Button size="sm" variant="secondary">Kecil</Button>
          </div>
        </Card>

        <Card title="Badge" meta="Kelas kesesuaian dan status">
          <div className="flex flex-wrap gap-2">
            <KelasBadge kelas={1} />
            <KelasBadge kelas={2} />
            <KelasBadge kelas={3} />
            <KelasBadge kelas={4} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge>Netral</Badge>
            <Badge tone="primary" cell>Taman eksisting</Badge>
            <Badge tone="success" cell>Aditivitas lolos</Badge>
            <Badge tone="warning" cell>Tepi wilayah</Badge>
            <Badge tone="danger" cell>NoData</Badge>
          </div>
        </Card>

        <Card title="Slider dan toggle" meta="Opasitas layer dan visibilitas">
          <Slider label="Opasitas" value={opacity} onValueChange={setOpacity} format={(v) => `${v} %`} />
          <Slider className="mt-4" label="Nonaktif" value={40} onValueChange={() => {}} disabled format={(v) => `${v} %`} />
          <div className="mt-4 space-y-1">
            <Toggle label="Kelas kesesuaian" description="CNN, 4 kelas" checked={on} onCheckedChange={setOn} />
            <Toggle label="Taman eksisting" checked={off} onCheckedChange={setOff} />
            <Toggle label="Nonaktif" checked={false} onCheckedChange={() => {}} disabled />
          </div>
        </Card>

        <Card title="Metrik dan angka" meta="Format id-ID, angka mono">
          <div className="grid grid-cols-2 gap-4">
            <Metric label="Contoh nilai" value={formatNumber(0.86421, 3)} note="Tiga desimal" />
            <Metric label="Contoh luas" value={formatHa(19120.234)} />
          </div>
          <p className="mt-4 text-[length:var(--text-sm)] text-ink-muted">
            SHAP bertanda: <span className="num text-shap-pos">{formatShap(0.2141)}</span>{" "}
            <span className="num text-shap-neg">{formatShap(-0.0842)}</span>
          </p>
        </Card>

        <Card title="Skeleton" meta="Bentuk konten yang sedang dimuat">
          <SkeletonGroup>
            <div className="flex items-center gap-3">
              <Skeleton className="size-10" rounded="md" />
              <Skeleton className="h-4 w-40" rounded="sm" />
            </div>
            <SkeletonText className="mt-4" lines={3} />
          </SkeletonGroup>
        </Card>

        <Card title="Toast" meta="Notifikasi singkat di kanan bawah">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => toast({ title: "Titik di luar wilayah studi", description: "Klik di dalam batas Kota Batu." })}>
              Info
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toast({ title: "Data dimuat", tone: "success" })}>
              Berhasil
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toast({ title: "Piksel tepi wilayah", description: "Jendela 15×15 memuat NoData.", tone: "warning" })}>
              Peringatan
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toast({ title: "API terputus", description: "Periksa server di port 8000.", tone: "danger" })}>
              Galat
            </Button>
          </div>
        </Card>
      </div>

      <Card className="mt-6" title="Empty state" meta="Arahkan kursor ke lembar peta">
        <EmptyState
          title="Belum ada piksel yang dipilih"
          description="Klik satu titik di peta untuk melihat indeks kesesuaian dan kontribusi tiap variabel."
          action={<Button variant="secondary">Pilih titik contoh</Button>}
        />
      </Card>
    </div>
  );
}
