import { ButtonLink, EmptyState } from "@/components";

export default function NotFoundPage() {
  return (
    <div className="page-container pb-16 pt-10">
      <EmptyState
        title="Halaman tidak ditemukan"
        description="Alamat ini tidak ada di SIRIH-BATU. Periksa ejaannya, atau kembali ke beranda."
        action={<ButtonLink to="/">Ke Beranda</ButtonLink>}
      />
    </div>
  );
}
