import { formatInt } from "@/lib/format";
import { architectureBlocks, augmentFactor, contextLabel, dec, splitPercent, type ModelInfoCard } from "./data";

/** Arsitektur 2D-CNN (PRD 4.5 point 3): the Keras summary of the card, folded into blocks. */
export function CnnArchitecture({ card }: { card: ModelInfoCard }) {
  const blocks = architectureBlocks(card.architecture, card.hyperparameters.dropout);
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[560px] border-collapse text-left text-[length:var(--text-sm)]" data-testid="arch-table">
        <caption className="sr-only">Arsitektur 2D-CNN per blok, dengan bentuk keluaran dan jumlah parameter</caption>
        <thead>
          <tr className="border-b border-hairline text-ink-muted">
            <th scope="col" className="py-2 pr-4 font-medium">Blok</th>
            <th scope="col" className="py-2 pr-4 font-medium">Layer</th>
            <th scope="col" className="py-2 pr-4 font-medium">Output</th>
            <th scope="col" className="py-2 text-right font-medium">Parameter</th>
          </tr>
        </thead>
        <tbody>
          {blocks.map((b) => (
            <tr key={b.blok} className="border-b border-hairline">
              <th scope="row" className="py-2.5 pr-4 font-medium text-ink">{b.blok}</th>
              <td className="py-2.5 pr-4 text-ink">{b.layer}</td>
              <td className="num whitespace-nowrap py-2.5 pr-4 text-ink">{b.output}</td>
              <td className="num py-2.5 text-right text-ink">{formatInt(b.params)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="pt-3 font-semibold text-ink">Total</th>
            <td className="pt-3 text-ink-muted" colSpan={2}>
              {formatInt(card.params.trainable)} dapat dilatih, {formatInt(card.params.non_trainable)} statistik BatchNorm
            </td>
            <td className="num pt-3 text-right font-semibold text-ink" data-testid="params-total">{formatInt(card.params.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Hiperparameter (PRD 4.5 point 4), straight from card.hyperparameters. */
export function Hyperparameters({ card }: { card: ModelInfoCard }) {
  const h = card.hyperparameters;
  const [, va, te] = splitPercent(h);
  const w = card.input.window_size;
  const items: [string, string][] = [
    ["Jendela (WINDOW)", `${w} × ${w} piksel, konteks ${contextLabel(card)}`],
    ["Langkah (STRIDE)", `${h.stride} piksel`],
    ["Rasio latar (BG_RATIO)", `1 : ${h.bg_ratio}`],
    ["Augmentasi", h.use_augmentation ? `${augmentFactor(card.samples)}×, rotasi dan flip` : "tidak dipakai"],
    ["Data uji (TEST)", `${te} %`],
    ["Data validasi (VAL)", `${va} %`],
    ["Blok CV spasial", h.cv_blocks.join(" × ")],
    ["Batch", String(h.batch_size)],
    ["Epoch maksimum", String(h.epochs)],
    ["Optimizer", `Adam, laju belajar ${dec(h.learning_rate, 3)}, ReduceLROnPlateau`],
    ["Dropout", dec(h.dropout, 1)],
    ["EarlyStopping", `patience ${h.patience} epoch`],
    ["Class weight", `latar ${dec(card.class_weight["0"])}, taman ${dec(card.class_weight["1"])}`],
    ["Seed", String(h.seed)],
  ];
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-8 sm:grid-cols-2" data-testid="hyperparameters">
      {items.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 border-b border-hairline py-2.5">
          <dt className="text-[length:var(--text-sm)] text-ink-muted">{k}</dt>
          <dd className="m-0 text-right tabular-nums text-[length:var(--text-sm)] text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
