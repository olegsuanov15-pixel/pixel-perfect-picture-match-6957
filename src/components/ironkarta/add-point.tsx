import { useState, useRef, type FormEvent } from "react";
import { MapPin, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { submitMark } from "@/lib/marks.functions";
import { participantQuery } from "@/lib/participant-query";
import { useParticipant } from "@/hooks/use-participant";
import { SurnameInput } from "./surname-input";
import { PlaceInput } from "./place-input";
import { CaptchaField } from "./captcha-field";
import { userMessage } from "@/lib/session";
import { safeReturnPath } from "@/lib/auth-flow";

export function AddPoint({ family = "", compact = false }: { family?: string; compact?: boolean }) {
  const { user, ready } = useParticipant();
  const { data: participant } = useQuery({ ...participantQuery(), enabled: Boolean(user) });
  const qc = useQueryClient();
  const save = useServerFn(submitMark);
  const formRef = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["participant"] });
    },
  });
  const returnTo = safeReturnPath(typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`);
  const ownPoint = Boolean(participant?.marks?.some((mark) => mark.status !== "rejected"));
  const held = Boolean(participant?.banned || participant?.review?.status === "pending" || participant?.review?.status === "rejected");
  const [countryDraft, setCountryDraft] = useState("");
  const [captcha, setCaptcha] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!formRef.current) return;
    const form = new FormData(formRef.current);
    mutation.mutate({
      data: {
        familyName: String(form.get("surname") ?? ""),
        country: String(form.get("country") ?? ""),
        city: String(form.get("city") ?? ""),
        countryTyped: String(form.get("country_typed") ?? ""),
        cityTyped: String(form.get("city_typed") ?? ""),
        who: "other",
        consent: true,
        processingConsent: true,
        website: String(form.get("website") ?? ""),
        ...(captcha ? { captcha } : {}),
      },
    });
  }

  if (!ready) {
    return (
      <section className="framed-tool" id="add-point">
        <h2 className="section-title">Добавить свою точку</h2>
        <div className="title-rule" />
        <p>Загружаем…</p>
      </section>
    );
  }

  if (user && held) {
    return (
      <section className="framed-tool" id="add-point">
        <h2 className="section-title">Добавить свою точку</h2>
        <div className="title-rule" />
        <p>{participant?.banned ? "Аккаунт заблокирован. Если хотите обжаловать, напишите в поддержку." : "Фамилия пока не принята. Точку поставить нельзя. Напишите в поддержку, что хотите и почему."}</p>
        <Button asChild variant="terra">
          <Link to="/support">Написать в поддержку</Link>
        </Button>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="framed-tool" id="add-point">
        <h2 className="section-title">Добавить свою точку</h2>
        <div className="title-rule" />
        <p>Чтобы поставить точку, зарегистрируйтесь. После фамилии, страны и города точка появится на карте.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button asChild variant="terra">
            <Link to="/register" search={{ returnTo }}>
              Зарегистрироваться
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/auth" search={{ returnTo }}>
              Войти
            </Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="framed-tool" id="add-point">
      <h2 className="section-title">{ownPoint ? "Добавить человека" : "Добавить свою точку"}</h2>
      <div className="title-rule" />
      {mutation.isSuccess ? (
        <>
          <div className="form-success" role="status">
            <CheckCircle2 size={24} />
            <strong>Спасибо, что вы с нами!</strong>
            <br />
            Отметка сохранена и отправлена на проверку. Она появится на карте после одобрения.
          </div>
          <Button variant="outline" className="w-full" onClick={() => mutation.reset()}>
            Добавить ещё одну
          </Button>
        </>
      ) : (
        <>
          {ownPoint ? (
            <p className="form-note" role="status">
              Ваша точка уже создана. Если хотите поменять страну или город, это можно сделать в{" "}
              <Link to="/profile" className="underline">
                личном кабинете
              </Link>
              . Ниже можно добавить родственника или человека без телефона.
            </p>
          ) : (
            <p className="form-note">
              Своя точка появляется после сохранения фамилии, страны и города в{" "}
              <Link to="/profile" className="underline">
                кабинете
              </Link>
              . Здесь можно добавить родственника или человека без телефона.
            </p>
          )}
          <form key={participant?.userId ?? "account"} ref={formRef} onSubmit={submit}>
            <SurnameInput name="surname" label="Фамилия" initial={family} required />
            <PlaceInput name="country" label="Страна" kind="country" placeholder="Например, Испания" maxLength={100} required onValue={setCountryDraft} />
            <PlaceInput name="city" label="Город" kind="city" country={countryDraft} placeholder="Где сейчас живёт этот человек?" maxLength={120} required />
            <CaptchaField onToken={setCaptcha} />
            <div className="honeypot" aria-hidden="true">
              <label>
                Сайт
                <input name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            <label className="consent">
              <input type="checkbox" required />
              <span>Разрешаю показать эту отметку на карте</span>
            </label>
            <label className="consent">
              <input type="checkbox" required />
              <span>
                Согласен на обработку данных по{" "}
                <Link to="/privacy" className="underline">
                  политике конфиденциальности
                </Link>
              </span>
            </label>
            <Button variant="terra" className="w-full h-11" type="submit" disabled={mutation.isPending}>
              <MapPin size={16} />
              {mutation.isPending ? "Сохраняем…" : "Отправить на проверку"}
            </Button>
            {mutation.error && (
              <p className="text-destructive text-sm mt-2" role="alert">
                {userMessage(mutation.error)}
              </p>
            )}
            <p className="form-note">{compact ? "Публикация после проверки модератором" : "Только город и фамилия. Публикация после проверки."}</p>
          </form>
        </>
      )}
    </section>
  );
}
