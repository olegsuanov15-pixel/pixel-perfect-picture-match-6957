import { useRef, useState } from "react";
import { useQueryClient, useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { approveCensusPoint, getCensusStatus } from "@/lib/marks.functions";
import { NOMINATIM_INTERVAL_MS } from "@/lib/nominatim";
import { userMessage } from "@/lib/session";

const censusQuery = () => queryOptions({ queryKey: ["moderation", "census"], queryFn: () => getCensusStatus() });

/** «Одобрить все из переписи»: точки идут по одной, прогресс виден, места без координат собираются в отдельный список. */
export function CensusBulk() {
  const { data } = useSuspenseQuery(censusQuery());
  const approve = useServerFn(approveCensusPoint);
  const qc = useQueryClient();
  const stop = useRef(false);
  const [run, setRun] = useState<{ done: number; approved: number; manual: number; total: number; running: boolean; error?: string } | null>(null);
  if (!data.queue.length && !data.manual.length && !run) return null;

  async function start() {
    stop.current = false;
    const ids = data.queue;
    const state = { done: 0, approved: 0, manual: 0, total: ids.length, running: true };
    setRun({ ...state });
    for (const id of ids) {
      if (stop.current) break;
      try {
        const outcome = await approve({ data: { id } });
        if (outcome.result === "approved") state.approved++;
        if (outcome.result === "manual") state.manual++;
        // Nominatim разрешает не больше запроса в секунду; точки из кэша идут без паузы.
        if ("network" in outcome && outcome.network) await new Promise((resolve) => setTimeout(resolve, NOMINATIM_INTERVAL_MS));
      } catch (error) {
        setRun({ ...state, running: false, error: userMessage(error) });
        await qc.invalidateQueries({ queryKey: ["moderation"] });
        return;
      }
      state.done++;
      setRun({ ...state });
    }
    setRun({ ...state, running: false });
    await qc.invalidateQueries({ queryKey: ["moderation"] });
  }

  return (
    <section className="census-bulk" aria-label="Точки из переписи">
      <h2>Перепись осетин</h2>
      <p>
        Ждут одобрения: {data.queue.length} · нужны координаты вручную: {data.manual.length} · уже одобрено: {data.approved}
      </p>
      <p className="text-muted-foreground">Координаты: OpenStreetMap</p>
      {run && (
        <div className="census-progress">
          <progress max={run.total || 1} value={run.done} />
          <p role="status">
            Одобрено {run.approved} · в ручной список {run.manual} · осталось {run.total - run.done} из {run.total}
            {!run.running && !run.error && " · готово"}
          </p>
          {run.error && <p role="alert" className="text-destructive">Остановлено: {run.error}. Уже одобренные точки сохранены, можно запустить снова.</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Button disabled={run?.running || !data.queue.length} onClick={() => void start()}>
          Одобрить все из переписи ({data.queue.length})
        </Button>
        {run?.running && (
          <Button variant="outline" onClick={() => (stop.current = true)}>
            Остановить
          </Button>
        )}
      </div>
      {data.manual.length > 0 && (
        <details className="census-manual">
          <summary>Нужны координаты вручную ({data.manual.length})</summary>
          <p className="text-sm text-muted-foreground">Эти точки остались на проверке. Одобрите их ниже по одной, указав координаты вручную.</p>
          <ul>
            {data.manual.map((p) => (
              <li key={p.id}>
                {p.family} · {p.country}
                {p.city ? ` · ${p.city}` : " · только страна"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
