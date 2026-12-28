import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { pageHead } from "@/data/demo";
export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      "О проекте",
      "Иронкарта: карта осетинских фамилий, которая помогает сохранять связь с родными местами.",
      { path: "/about", image: "/og/page/o-proekte.jpg" },
    ),
  component: About,
});
function About() {
  return (
    <main className="page-main">
      <article className="prose-page">
        <div className="eyebrow">Из Осетии. С любовью.</div>
        <h1>Иронкарта</h1>
        <p>
          Мы живём в разных странах, говорим на разных языках и выбираем разные дороги. Но связь с
          родными местами и своими людьми остаётся с нами.
        </p>
        <h2>Разные города. Одни корни.</h2>
        <p>
          Иронкарта задумана как место встречи: карта осетинских фамилий, семейные истории и
          возможность найти своих по всему миру.
        </p>
        <h2>Бережно к личному</h2>
        <p>
          На карте только фамилия и город, без точных адресов. Отметка предполагает согласие её
          участника.
        </p>
        <div className="demo-notice">
          Каталог и поиск подключены к базе. История публикуется по источникам, а места участников
          появляются только после одобрения и с их согласия. Отправленные отметки сохраняются и
          проходят проверку модератором перед публикацией.
        </div>
        <h2>Источники карты</h2>
        <p data-testid="map-sources">
          Подложка карты: © участники{" "}
          <a href="https://www.openstreetmap.org/copyright" className="underline" rel="noopener">
            OpenStreetMap
          </a>{" "}
          (ODbL), плитки OpenFreeMap. Названия и координаты городов и сёл для отметок: OpenStreetMap
          (ODbL) и{" "}
          <a href="https://www.geonames.org/" className="underline" rel="noopener">
            GeoNames
          </a>{" "}
          (CC BY 4.0).
        </p>
        <Link to="/" className="text-link">
          Вернуться к карте <ArrowRight />
        </Link>
      </article>
    </main>
  );
}
