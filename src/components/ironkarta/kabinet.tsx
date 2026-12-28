import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Suspense, useMemo } from "react";
import { Lock } from "lucide-react";
import { Panorama } from "./panorama";
import { SurnamePage, SurnameTabs, type SurnameTab } from "./surname-page";
import { Button } from "@/components/ui/button";
import { useParticipant } from "@/hooks/use-participant";
import { catalogQuery, familyQuery } from "@/lib/catalog-query";
import { myLineQuery, generationLabel } from "@/lib/my-line";
import { inboxQuery } from "@/lib/messaging-query";
import { decideConversation } from "@/lib/messaging.functions";
import { familiesByKey, monumentsOfFamily, monumentsQuery } from "@/lib/monuments";
import { familyGenitive, type FamilyPlace } from "@/lib/rodoslovnaya";
import { collectVillages } from "@/lib/villages";
import { distanceKm } from "@/lib/map-villages";
import { homePlaces } from "@/data/village-places";
import { profileInitials } from "@/lib/profile-view";
import {
  inboxNews,
  lineCountPhrase,
  nameFromPatronymic,
  nextGenerationGenitive,
  ownMarkState,
  personName,
  plural,
  shortWhen,
  worldStats,
} from "@/lib/kabinet";
import { KabinetCircle, KabinetLine, useKabinetRodo } from "./rodoslovnaya-tab";
import { WorldMap } from "./world-map";
import { userMessage } from "@/lib/session";

type Participant = {
  userId: string;
  profile: {
    display_name: string | null;
    family_name: string | null;
    city: string | null;
    country: string | null;
    show_on_map: boolean | null;
    surname_form?: string | null;
  } | null;
  avatarUrl: string | null;
  moderator: boolean;
  marks: { id: string; country: string; city: string | null; status: string; moderation_note: string | null; families: { name: string } | null }[];
};

/** Куда ведут ссылки настроек: раздел редактирования профиля с якорем. */
export type KabinetSettings = "profile" | "visibility" | "blocked" | "delete-line";

/** Личный кабинет «Мой род» (/profile). Всё из настоящих данных; чего нет, того блока нет. */
export function Kabinet({
  data,
  onSettings,
  tab = "overview",
  onTab,
}: {
  data: Participant;
  onSettings: (to: KabinetSettings) => void;
  /** Вкладки рода, как на странице фамилии (задание 28.12.2026): «Обзор» — сам кабинет, остальные — раздел своей фамилии. */
  tab?: SurnameTab;
  onTab?: (tab: SurnameTab) => void;
}) {
  const { user } = useParticipant();
  const line = useQuery({ ...myLineQuery(user?.id ?? ""), enabled: Boolean(user) });
  const profile = data.profile;
  const familyRef = line.data?.familySlug ?? profile?.family_name?.trim() ?? "";
  const familyData = useQuery({ ...familyQuery(familyRef), enabled: Boolean(familyRef) });
  const catalog = useQuery(catalogQuery("", "places"));
  const family = familyData.data?.family ?? null;
  const details = familyData.data?.details ?? null;
  const people = line.data?.people ?? [];

  // Родовое село: первое селение из family_details, как на странице фамилии.
  const homeRaw = details?.home_villages?.[0]?.trim() ?? "";
  // «Мамисонское ущелье · Ксурт»: после точки и точки с запятой идут другие места (село предка), в подпись — только ущелье.
  const region = (details?.region ?? "").split(/[;·]/)[0]!.trim();
  const home = homeRaw ? homePlaces(homeRaw, details?.region ?? "")[0] ?? null : null;
  const village = home ? { name: home.name, region, center: home.center } : null;

  const name =
    personName(profile?.display_name, family?.name ?? profile?.family_name, profile?.surname_form === "f" ? "f" : "m") ||
    "Участник Иронкарты";
  const city = profile?.city?.trim() ?? "";

  return (
    <main className="page-main app-content kabinet">
      <section className="kab-hero">
        <Panorama alt="" />
        <div className="kab-hero-person">
          {data.avatarUrl ? (
            <img className="kab-avatar" src={data.avatarUrl} alt="Фото профиля" />
          ) : (
            <span className="kab-avatar" aria-hidden="true">
              {profileInitials(profile?.display_name, profile?.family_name)}
            </span>
          )}
          <div className="kab-hero-text">
            <h1>{name}</h1>
            <p className="kab-hero-meta">
              {family ? (
                <span>
                  Род{" "}
                  <Link to="/surname/$slug" params={{ slug: family.slug }}>
                    {familyGenitive(family.name)}
                  </Link>
                </span>
              ) : familyRef && (familyData.isPending || familyData.isFetching) ? (
                profile?.family_name?.trim() ? <span>Род {familyGenitive(profile.family_name.trim())}</span> : null
              ) : (
                <span>
                  Фамилия рода не указана ·{" "}
                  <button type="button" className="kab-inline-link" onClick={() => onSettings("profile")}>
                    указать
                  </button>
                </span>
              )}
              {village && (
                <span>
                  родовое село {village.name}
                  {village.region ? `, ${village.region}` : ""}
                </span>
              )}
              {city && <span>сейчас {city}</span>}
            </p>
          </div>
        </div>
        <Button variant="outline" className="kab-hero-edit kab-btn" onClick={() => onSettings("profile")}>
          Редактировать профиль
        </Button>
      </section>

      {familyRef && <SurnameTabs tab={tab} onTab={(next) => onTab?.(next)} />}
      {familyRef && tab !== "overview" ? (
        <Suspense fallback={<p className="kab-muted">Загружаем…</p>}>
          <SurnamePage slug={family?.slug ?? familyRef} tab={tab} onTab={(next) => onTab?.(next)} embedded />
        </Suspense>
      ) : (
      <div className="kab-grid">
        <Inbox userId={data.userId} family={family?.name ?? ""} />
        {family && familyData.data && catalog.data ? (
          <RodSections
            family={family}
            progenitor={details?.progenitor ?? null}
            data={familyData.data}
            catalog={catalog.data}
            people={people}
            participant={data}
            village={village}
            homeRaw={homeRaw}
            onSettings={onSettings}
          />
        ) : (
          <section className="kab-card kab-wide">
            <h2>Мой род</h2>
            {familyRef && (familyData.isPending || catalog.isPending) ? (
              <p className="kab-muted">Загружаем…</p>
            ) : (
              <>
                <p>Укажите фамилию в профиле, и здесь появятся ваш род, линия и родовое село.</p>
                <div className="kab-actions">
                  <Button className="kab-btn kab-btn-primary" onClick={() => onSettings("profile")}>Указать фамилию</Button>
                </div>
              </>
            )}
          </section>
        )}
        <section className="kab-card kab-full kab-soon">
          <div>
            <h2>
              Возможное родство <span className="kab-soon-badge">скоро</span>
            </h2>
            <p>
              Когда другие {family?.name ?? "участники"} запишут свои линии, здесь появятся совпадения по предкам.
              Связаться можно только по взаимному согласию.
            </p>
          </div>
        </section>
      </div>
      )}

      <nav className="kab-footer" aria-label="Настройки">
        <button type="button" onClick={() => onSettings("profile")}>Редактировать профиль</button>
        <button type="button" onClick={() => onSettings("visibility")}>Видимость на карте</button>
        <Link to="/messages">Сообщения</Link>
        <button type="button" onClick={() => onSettings("blocked")}>Заблокированные</button>
        {people.length > 0 && (
          <button type="button" onClick={() => onSettings("delete-line")}>Удалить мою линию</button>
        )}
        {data.moderator && <Link to="/admin">Админка</Link>}
      </nav>
    </main>
  );
}

/** «Входящие»: только когда есть новые запросы или непрочитанные сообщения. Модерация сюда не идёт. */
function Inbox({ userId, family }: { userId: string; family: string }) {
  const qc = useQueryClient();
  const inbox = useQuery(inboxQuery());
  const decide = useServerFn(decideConversation);
  const decision = useMutation({
    mutationFn: decide,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["messages"] }),
  });
  const rows = inboxNews(inbox.data ?? [], userId);
  if (!rows.length) return null;
  return (
    <section className="kab-card kab-full kab-inbox" aria-label="Входящие">
      <div className="kab-card-head">
        <h2>
          Входящие · {rows.length} {plural(rows.length, ["новое", "новых", "новых"])}
        </h2>
        <Link to="/messages">Все сообщения</Link>
      </div>
      <ul>
        {rows.map((row) => {
          const who = row.name || "Участник Иронкарты";
          const sameRod = row.family && row.family === family;
          return (
            <li key={row.id} className={row.kind === "request" ? "is-request" : "is-message"}>
              <span className="kab-new-dot" aria-label="новое" />
              {row.avatarUrl ? (
                <img className="kab-face" src={row.avatarUrl} alt="" />
              ) : (
                <span className={row.kind === "request" ? "kab-face" : "kab-face is-green"} aria-hidden="true">
                  {who.charAt(0).toLocaleUpperCase("ru")}
                </span>
              )}
              <span className="kab-inbox-text">
                <strong>
                  {row.kind === "request"
                    ? `${who}${row.family ? ` из рода ${familyGenitive(row.family)}` : ""} хочет познакомиться`
                    : `${who}: «${row.last_body ?? ""}»`}
                </strong>
                <small>
                  {row.kind === "request"
                    ? `Запрос${sameRod ? " из вашего рода" : ""} · писать можно, когда вы примете`
                    : "Сообщение"}
                  <span className="kab-when-phone"> · {shortWhen(row.updated_at)}</span>
                </small>
              </span>
              <time className="kab-when" dateTime={row.updated_at}>
                {shortWhen(row.updated_at)}
              </time>
              {row.kind === "request" ? (
                <span className="kab-inbox-actions">
                  <Button
                    className="kab-btn kab-btn-primary"
                    disabled={decision.isPending}
                    onClick={() => decision.mutate({ data: { id: row.id, decision: "accepted" } })}
                  >
                    Принять
                  </Button>
                  <Button
                    variant="outline"
                    className="kab-btn kab-btn-ghost"
                    disabled={decision.isPending}
                    onClick={() => decision.mutate({ data: { id: row.id, decision: "declined" } })}
                  >
                    Отклонить
                  </Button>
                </span>
              ) : (
                <span className="kab-inbox-actions">
                  <Button asChild variant="outline" className="kab-btn kab-btn-ghost">
                    <Link to="/messages" search={{ conversation: row.id }}>
                      Ответить
                    </Link>
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {decision.error && (
        <p role="alert" className="text-destructive">
          {userMessage(decision.error)}
        </p>
      )}
    </section>
  );
}

type FamilyData = NonNullable<Awaited<ReturnType<NonNullable<ReturnType<typeof familyQuery>["queryFn"]>>>>;
type CatalogData = Awaited<ReturnType<NonNullable<ReturnType<typeof catalogQuery>["queryFn"]>>>;

function RodSections({
  family,
  progenitor,
  data,
  catalog,
  people,
  participant,
  village,
  homeRaw,
  onSettings,
}: {
  family: FamilyData["family"];
  progenitor: string | null;
  data: FamilyData;
  catalog: CatalogData;
  people: Parameters<typeof useKabinetRodo>[0]["people"];
  participant: Participant;
  village: { name: string; region: string; center: { latitude: number; longitude: number } | null } | null;
  homeRaw: string;
  onSettings: (to: KabinetSettings) => void;
}) {
  const places = useMemo(() => {
    const slugById = new Map(catalog.allFamilies.map((item) => [item.id, item.slug]));
    return new Map<string, FamilyPlace>(
      catalog.details.flatMap((row) => {
        const slugOf = slugById.get(row.family_id);
        return slugOf ? [[slugOf, { home_villages: row.home_villages, region: row.region }] as const] : [];
      }),
    );
  }, [catalog]);
  const navigate = useNavigate();
  const rodo = useKabinetRodo({ familyName: family.name, progenitor, lineage: data.lineage, places, people });
  const monumentsData = useQuery(monumentsQuery());

  // Моя линия.
  const labels = [...people].sort((a, b) => a.generation - b.generation).map((p) => generationLabel(p.generation).toLowerCase());
  const nextGeneration = people.length;
  const top = people.find((p) => p.generation === nextGeneration - 1);
  const next = people.length
    ? { label: generationLabel(nextGeneration).toLowerCase(), name: nameFromPatronymic(top?.patronymic) }
    : null;

  // По миру: одобренные публичные отметки фамилии; своя — по id отметки участника.
  const cities = data.cities;
  const stats = worldStats(cities);
  const ownMarks = participant.marks.filter((mark) => !mark.families || mark.families.name === family.name);
  const own = ownMarkState(ownMarks, participant.profile?.show_on_map ?? true);
  const ownMark = ownMarks.find((mark) => mark.id === own.markId);
  const ownCity = own.markId
    ? cities.find((city) => city.id === own.markId || city.families.some((item) => item.pointId === own.markId)) ??
      cities.find((city) => ownMark && city.country === ownMark.country && (city.city ?? "") === (ownMark.city ?? ""))
    : undefined;
  const ownPublic = ownCity?.id ?? "";
  const rejectedNote = own.kind === "rejected" ? ownMarks.find((m) => m.status === "rejected")?.moderation_note : null;

  // Родовое село: страница села и родовые памятники фамилии в пределах 1 км от его точки.
  const villagePage = homeRaw
    ? collectVillages(catalog.allFamilies, catalog.details).find(
        (item) => item.raws.includes(homeRaw) && item.families.some((f) => f.id === family.id),
      )
    : undefined;
  const rodMonuments =
    village?.center && monumentsData.data
      ? monumentsOfFamily(monumentsData.data, family, familiesByKey(catalog.allFamilies)).filter(
          (m) => distanceKm(village.center!, { latitude: m.lat, longitude: m.lng }) <= 1,
        )
      : [];

  return (
    <>
      <section className="kab-card kab-wide kab-rod">
        <div className="kab-card-head">
          <h2>Мой род</h2>
          {rodo.version && <span className="kab-muted">{rodo.version}</span>}
        </div>
        {rodo.tree && rodo.layout ? (
          <>
            {rodo.summary && <p className="kab-summary">{rodo.summary}</p>}
            <div className="kab-circle-wrap">
              <span className="kab-pan-hint">Схему можно двигать и отдалять двумя пальцами</span>
              <KabinetCircle
                tree={rodo.tree}
                layout={rodo.layout}
                onOpen={(slug) => void navigate({ to: "/surname/$slug", params: { slug }, search: { tab: "tree" } as never })}
              />
            </div>
            <div className="kab-actions">
              <Button asChild className="kab-btn kab-btn-primary">
                <Link to="/profile" search={{ tab: "tree" } as never}>
                  Открыть родословную
                </Link>
              </Button>
              <Button asChild variant="outline" className="kab-btn kab-btn-ghost">
                <Link to="/profile" search={{ tab: "tree" } as never} hash="odnogo-kornya">
                  Фамилии одного корня
                </Link>
              </Button>
            </div>
          </>
        ) : (
          <>
            <p>Родословная {familyGenitive(family.name)} пока не найдена в источниках.</p>
            <div className="kab-actions">
              <Button asChild variant="outline" className="kab-btn kab-btn-ghost">
                <Link to="/surname/$slug" params={{ slug: family.slug }}>
                  Страница фамилии
                </Link>
              </Button>
            </div>
          </>
        )}
      </section>

      <section className="kab-card kab-narrow kab-line">
        <div className="kab-card-head">
          <h2>Моя линия</h2>
          {people.length > 0 && <Link to="/my-line">Изменить</Link>}
        </div>
        {rodo.own ? (
          <>
            <p className="kab-muted">
              <Lock className="kab-lock" aria-hidden="true" />
              От вас до предка {rodo.own.anchor} · видите только вы
            </p>
            <KabinetLine line={rodo.own} anchorNote={rodo.anchorNote} next={next} />
            <p className="kab-hint">
              {lineCountPhrase(labels)}. Следующий шаг: {next?.label}.
            </p>
            <Button asChild className="kab-btn kab-btn-primary kab-wide-button">
              <Link to="/my-line">Добавить {nextGenerationGenitive(nextGeneration)}</Link>
            </Button>
          </>
        ) : (
          <>
            <p className="kab-muted">
              <Lock className="kab-lock" aria-hidden="true" />
              Линия по отцу: от вас к предкам · видите только вы
            </p>
            <p>Начните с себя, отца и деда. Линия появится на родословной {familyGenitive(family.name)}.</p>
            <Button asChild className="kab-btn kab-btn-primary kab-wide-button">
              <Link to="/my-line">Записать линию</Link>
            </Button>
          </>
        )}
      </section>

      <section className="kab-card kab-wide kab-world">
        <h2>{family.name} по миру</h2>
        {cities.length ? (
          <>
            <div className="kab-map">
              <WorldMap
                points={cities.flatMap((point) =>
                  point.latitude == null || point.longitude == null
                    ? []
                    : [{ id: point.id, family: family.name, slug: family.slug, country: point.country, city: point.city, latitude: point.latitude, longitude: point.longitude, count: point.count }],
                )}
                selected={ownPublic}
                showPopup={false}
              />
            </div>
            <div className="kab-stats">
              <div>
                <strong>{stats.countries.length}</strong>
                <span>
                  {plural(stats.countries.length, ["страна", "страны", "стран"])}: {stats.countries.join(", ")}
                </span>
              </div>
              <div>
                <strong>{stats.count}</strong>
                <span>{plural(stats.count, ["отметка", "отметки", "отметок"])} на карте</span>
              </div>
              {stats.topCity && (
                <div>
                  <strong>{stats.topCity.city}</strong>
                  <span>
                    больше всего {familyGenitive(family.name)}: {stats.topCity.count}
                  </span>
                </div>
              )}
            </div>
          </>
        ) : (
          <p>Пока никто из {familyGenitive(family.name)} не отметился на карте.</p>
        )}
        <p className="kab-own-mark">
          {own.kind === "none" ? (
            <>
              Вашей отметки на карте пока нет ·{" "}
              <Link to="/surname/$slug" params={{ slug: family.slug }}>
                добавить
              </Link>
            </>
          ) : (
            <>
              Ваша отметка: {own.place} ·{" "}
              {own.kind === "shown" ? (
                <Link to="/" search={{ q: family.name } as never}>
                  показана на карте
                </Link>
              ) : own.kind === "pending" ? (
                "на проверке"
              ) : own.kind === "hidden" ? (
                "скрыта, в профиле выключен показ на карте"
              ) : (
                `отклонена${rejectedNote ? `: ${rejectedNote}` : ""}`
              )}{" "}
              ·{" "}
              <button type="button" className="kab-inline-link" onClick={() => onSettings("visibility")}>
                изменить
              </button>
            </>
          )}
        </p>
      </section>

      {village && (
        <section className="kab-card kab-narrow kab-village">
          <div className="kab-village-head">
            <Panorama alt="" />
            <h2>Родовое село {village.name}</h2>
          </div>
          <div className="kab-village-body">
            {village.region && <p>{village.region}</p>}
            {rodMonuments.length > 0 && (
              <p>
                Памятники рода:{" "}
                {rodMonuments.map((m, index) => (
                  <span key={m.id}>
                    {index ? ", " : ""}
                    <a href={`https://lostosetia.ru/object/${m.id}/`} target="_blank" rel="noreferrer">
                      {m.name.slice(m.name.indexOf(".") + 1).trim()}
                    </a>
                  </span>
                ))}
              </p>
            )}
            {villagePage && (
              <Link to="/village/$slug" params={{ slug: villagePage.slug }} className="kab-strong-link">
                Страница села
              </Link>
            )}
          </div>
        </section>
      )}
    </>
  );
}
