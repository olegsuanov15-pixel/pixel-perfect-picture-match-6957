import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { pageHead } from "@/data/demo";
import { inboxQuery, threadQuery } from "@/lib/messaging-query";
import { decideConversation, readConversation, sendMessage, setBlock } from "@/lib/messaging.functions";
import { canSendInConversation, type Conversation } from "@/lib/messaging-rules";
import { useParticipant } from "@/hooks/use-participant";
import { useMessagingLive } from "@/hooks/use-messaging-live";
import { participantQuery } from "@/lib/participant-query";
import { profileInitials } from "@/lib/profile-view";
import { ReportDialog } from "@/components/messaging/report-dialog";
import { myLineQuery } from "@/lib/my-line";
import { catalogQuery, familyQuery } from "@/lib/catalog-query";
import {
  acceptedNote,
  avatarTone,
  commonAncestor,
  dayLabel,
  listWhen,
  messageTime,
  peerName,
  rodGenitive,
  rootPhrase,
} from "@/lib/messaging-view";
import { userMessage } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => pageHead("Сообщения", "Личные диалоги и запросы на переписку участников Иронкарты."),
  validateSearch: (s: Record<string, unknown>): { conversation?: string } =>
    typeof s["conversation"] === "string" ? { conversation: s["conversation"] } : {},
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(inboxQuery());
  },
  component: Messages,
});

const PHONE = "(max-width: 860px)";
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

function Face({ row, size }: { row: Conversation; size: "list" | "head" }) {
  const cls = `msg-face msg-face-${size}`;
  return row.avatarUrl ? (
    <img src={row.avatarUrl} alt="" className={cls} />
  ) : (
    <span className={`${cls} ${avatarTone(row.peer_id)}`} aria-hidden="true">
      {profileInitials(row.name, row.family)}
    </span>
  );
}

/** Адрес страницы рода собеседника: из профиля, иначе точное совпадение названия в каталоге. */
function useFamilySlug(row: Conversation) {
  const { data } = useQuery({ ...catalogQuery("", "names"), enabled: !row.family_slug && Boolean(row.family) });
  if (row.family_slug) return row.family_slug;
  const name = row.family.trim();
  return data?.allFamilies.find((family) => family.name === name)?.slug ?? null;
}

/** «род Суановых · Москва», род ссылкой на страницу фамилии. */
function PeerMeta({
  row,
  ancestor,
  capital,
  split,
}: {
  row: Conversation;
  ancestor?: string | null;
  capital?: boolean;
  /** Телефон, шапка диалога: «род · город» первой строкой, «один род, от Суана» второй. */
  split?: boolean;
}) {
  const slug = useFamilySlug(row);
  const family = row.family.trim();
  const rod = family ? (
    <span>
      {capital ? "Род" : "род"}{" "}
      {slug ? (
        <Link to="/surname/$slug" params={{ slug }} className="msg-rod-link" onClick={(event) => event.stopPropagation()}>
          {rodGenitive(family)}
        </Link>
      ) : (
        rodGenitive(family)
      )}
    </span>
  ) : null;
  const place = [rod, row.city.trim() ? <span>{row.city.trim()}</span> : null].filter(Boolean);
  if (split) {
    if (!place.length && !ancestor) return null;
    return (
      <span className="msg-meta msg-meta-split">
        {place.length > 0 && (
          <span className="msg-meta-line">
            {place.map((part, index) => (
              <Fragment key={index}>
                {index > 0 && " · "}
                {part}
              </Fragment>
            ))}
          </span>
        )}
        {ancestor && <span className="msg-meta-line">{ancestor}</span>}
      </span>
    );
  }
  const parts = [...place, ancestor ? <span>{ancestor}</span> : null].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className="msg-meta">
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && " · "}
          {part}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * «оба рода от Суана» / «один род, от Суана»: только когда линии есть у обоих (своя — из «Моей линии», у собеседника —
 * флаг has_line в принятом диалоге) и обе фамилии сходятся у предка-человека на одобренной схеме рода.
 * «Общий предок» здесь не пишем: это для «Возможного родства», когда совпадут сами линии.
 */
function useCommonAncestor(row: Conversation) {
  const { user } = useParticipant();
  const mine = useQuery({ ...myLineQuery(user?.id ?? ""), enabled: Boolean(user) && row.has_line === true });
  const mySlug = mine.data?.familySlug ?? null;
  const peerSlug = useFamilySlug(row);
  const bothLines = row.has_line === true && (mine.data?.people.length ?? 0) > 0;
  const lineage = useQuery({ ...familyQuery(mySlug ?? ""), enabled: bothLines && Boolean(mySlug && peerSlug) });
  return bothLines ? rootPhrase(commonAncestor(lineage.data?.lineage, mySlug, peerSlug), mySlug === peerSlug) : null;
}

function Messages() {
  const { data } = useSuspenseQuery(inboxQuery());
  const { user } = useParticipant();
  useMessagingLive(user?.id);
  const participant = useQuery({ ...participantQuery(), enabled: Boolean(user) });
  const { conversation } = Route.useSearch();
  const navigate = useNavigate();
  const phone = usePhone();
  const requests = data.filter((c) => c.status === "pending" && c.recipient_id === user?.id);
  const dialogs = data.filter((c) => !(c.status === "pending" && c.recipient_id === user?.id));
  const opened = data.find((c) => c.id === conversation);
  const [tab, setTab] = useState<"dialogs" | "requests">(
    opened && requests.includes(opened) ? "requests" : !dialogs.length && requests.length ? "requests" : "dialogs",
  );
  const rows = tab === "requests" ? requests : dialogs;
  // На компьютере последний диалог открыт сразу; на телефоне — список, диалог по нажатию.
  const selected = opened ?? (phone ? undefined : rows[0]);
  const open = (id?: string) => void navigate({ to: "/messages", search: id ? { conversation: id } : {}, replace: !id });

  if (participant.data?.banned) {
    return (
      <main className="page-main msg-page">
        <h1>Сообщения</h1>
        <p>Аккаунт заблокирован. Писать нельзя. Если хотите обжаловать, напишите в поддержку.</p>
        <Link to="/support">Написать в поддержку</Link>
      </main>
    );
  }

  return (
    <main className="page-main msg-page">
      <div className="msg-title">
        <h1>Сообщения</h1>
        <p>Писать можно только тем, кто принял ваш запрос</p>
      </div>
      <div className={`msg-card ${selected && phone ? "msg-card-chat" : ""}`}>
        <aside className="msg-aside" aria-label="Список диалогов">
          <div className="msg-tabs" role="tablist" aria-label="Сообщения">
            <button type="button" role="tab" aria-selected={tab === "dialogs"} onClick={() => setTab("dialogs")}>
              Диалоги · {dialogs.length}
            </button>
            <button type="button" role="tab" aria-selected={tab === "requests"} onClick={() => setTab("requests")}>
              Запросы · {requests.length}
              {requests.length > 0 && <span className="msg-dot" aria-label="есть новые запросы" />}
            </button>
          </div>
          {!rows.length && (
            <p className="msg-empty">{tab === "requests" ? "Новых запросов нет." : "Диалогов пока нет."}</p>
          )}
          <ul className="msg-list">
            {rows.map((row) => (
              <li key={row.id}>
                <div className={`msg-row ${selected?.id === row.id ? "is-active" : ""} ${row.unread > 0 ? "is-unread" : ""}`}>
                  <Face row={row} size="list" />
                  <span className="msg-row-text">
                    <span className="msg-row-top">
                      <button type="button" className="msg-row-open" onClick={() => open(row.id)}>
                        {peerName(row)}
                      </button>
                      <time>{listWhen(row.last_at ?? row.updated_at)}</time>
                    </span>
                    <PeerMeta row={row} />
                    <span className="msg-row-last">
                      {row.status === "pending" && row.recipient_id !== user?.id
                        ? "Запрос отправлен · ждёт ответа"
                        : row.status === "declined"
                          ? "Запрос не принят"
                          : `${row.last_from_me ? "Вы: " : ""}${row.last_body ?? ""}`}
                    </span>
                  </span>
                  {row.unread > 0 && (
                    <span className="msg-unread" aria-label={`${row.unread} непрочитанных`}>
                      {row.unread}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="msg-hint-phone">Писать можно только тем, кто принял ваш запрос.</p>
        </aside>
        {selected ? (
          <Chat key={selected.id} row={selected} phone={phone} onBack={() => open()} />
        ) : (
          !phone && (
            <section className="msg-chat msg-chat-empty">
              <p>{tab === "requests" ? "Новых запросов нет." : "Диалогов пока нет. Написать можно участнику с отметкой на карте."}</p>
            </section>
          )
        )}
      </div>
    </main>
  );
}

function Chat({ row, phone, onBack }: { row: Conversation; phone: boolean; onBack: () => void }) {
  const { user } = useParticipant();
  const qc = useQueryClient();
  const { data, error } = useQuery(threadQuery(row.id));
  const [body, setBody] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const send = useServerFn(sendMessage);
  const decide = useServerFn(decideConversation);
  const block = useServerFn(setBlock);
  const read = useServerFn(readConversation);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["messages"] });
  const sending = useMutation({
    mutationFn: send,
    onSuccess: () => {
      setBody("");
      refresh();
    },
  });
  const decision = useMutation({ mutationFn: decide, onSuccess: refresh });
  const blocking = useMutation({ mutationFn: block, onSuccess: refresh });
  const ancestor = useCommonAncestor(row);
  const myRead = data?.reads.find((r) => r.user_id === user?.id)?.read_at;
  const lastId = data?.messages.at(-1)?.id;

  useEffect(() => {
    if (!data) return;
    end.current?.scrollIntoView({ block: "nearest" });
    const fresh = data.messages.some(
      (m) => m.sender_id !== user?.id && Date.parse(m.created_at) > Date.parse(myRead ?? "1970-01-01"),
    );
    if (fresh) void read({ data: { id: row.id } }).then(refresh).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, row.id, user?.id, myRead]);

  const canSend = canSendInConversation(row.status, row.blocked, row.banned);
  const peerRead = data?.reads.find((r) => r.user_id === row.peer_id)?.read_at;
  const note = acceptedNote(row, user?.id);
  const incoming = row.status === "pending" && row.recipient_id === user?.id && !row.blocked && !row.banned;
  const days = useMemo(() => data?.messages.map((m) => dayLabel(m.created_at)) ?? [], [data]);
  function submit() {
    if (body.trim() && !sending.isPending && canSend) sending.mutate({ data: { id: row.id, body } });
  }

  return (
    <section className={`msg-chat ${phone ? "msg-chat-phone" : ""}`} aria-label="Окно чата">
      <header className="msg-chat-head">
        {phone && (
          <button type="button" className="msg-back" aria-label="Назад к сообщениям" onClick={onBack}>
            <ArrowLeft />
          </button>
        )}
        <Face row={row} size="head" />
        <div className="msg-chat-who">
          <h2>{peerName(row)}</h2>
          <PeerMeta row={row} ancestor={ancestor} capital={!phone} split={phone} />
        </div>
        <div className="msg-chat-actions">
          <span className="msg-chat-report">
            <ReportDialog id={row.id} iconOnly />
          </span>
          <button
            type="button"
            className="msg-block"
            disabled={blocking.isPending || row.blocked}
            onClick={() => {
              if (window.confirm(`Заблокировать ${peerName(row)}? Переписка с этим участником закроется.`))
                blocking.mutate({ data: { target: row.peer_id, blocked: true } });
            }}
          >
            {row.blocked ? "Заблокирован" : "Заблокировать"}
          </button>
        </div>
      </header>
      <div className="msg-scroll" aria-label="Сообщения диалога">
        {error && (
          <p role="alert" className="msg-error">
            {userMessage(error)}
          </p>
        )}
        {!data && !error && <p className="msg-day">Загружаем…</p>}
        {data?.messages.map((m, index) => {
          const own = m.sender_id === user?.id;
          const newDay = index === 0 || days[index] !== days[index - 1];
          return (
            <Fragment key={m.id}>
              {newDay && <p className="msg-day">{index === 0 && note ? `${days[index]} · ${note}` : days[index]}</p>}
              <article className={`msg-bubble ${own ? "is-own" : ""}`}>
                <p className="msg-bubble-text">{m.body}</p>
                <p className="msg-bubble-time">
                  <time dateTime={m.created_at}>{messageTime(m.created_at)}</time>
                  {own && peerRead && Date.parse(peerRead) >= Date.parse(m.created_at) && " · прочитано"}
                  {!own && <ReportDialog id={row.id} message={m.id} iconOnly />}
                </p>
              </article>
            </Fragment>
          );
        })}
        <div ref={end} />
      </div>
      {incoming ? (
        <div className="msg-decide">
          <p>{peerName(row)} хочет познакомиться. Писать друг другу можно будет после того, как вы примете запрос.</p>
          <div>
            <button
              type="button"
              className="msg-btn msg-btn-primary"
              disabled={decision.isPending}
              onClick={() => decision.mutate({ data: { id: row.id, decision: "accepted" } })}
            >
              Принять
            </button>
            <button
              type="button"
              className="msg-btn"
              disabled={decision.isPending}
              onClick={() => decision.mutate({ data: { id: row.id, decision: "declined" } })}
            >
              Отклонить
            </button>
          </div>
        </div>
      ) : !canSend ? (
        <p className="msg-closed">
          {row.banned
            ? "Участник заблокирован на сайте"
            : row.blocked
              ? "Переписка заблокирована"
              : row.status === "declined"
                ? "Запрос не принят"
                : "Запрос отправлен · ждёт ответа"}
        </p>
      ) : (
        <form
          className="msg-form"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label htmlFor="msg-body" className="sr-only">
            Сообщение
          </label>
          <textarea
            id="msg-body"
            rows={1}
            maxLength={2000}
            placeholder={phone ? "Сообщение" : "Написать сообщение"}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(pointer:fine)").matches) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <button
            type="submit"
            className="msg-send"
            aria-label="Отправить сообщение"
            disabled={sending.isPending || !body.trim()}
          >
            {phone ? <ArrowRight aria-hidden="true" /> : "Отправить"}
          </button>
        </form>
      )}
      {(sending.error || decision.error || blocking.error) && (
        <p role="alert" className="msg-error">
          {userMessage(sending.error || decision.error || blocking.error)}
        </p>
      )}
    </section>
  );
}
