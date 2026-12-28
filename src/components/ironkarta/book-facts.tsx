import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Users } from "lucide-react";
import { censusSummary, cleanQuote, factSource, showSummary, type BookFact, type KinLink } from "@/lib/book-facts";

/** Список фактов из книг: пересказ (если он ничего не добавляет к цитате), дословная цитата и книга со страницей. */
export function BookFactList({ facts, first = 3 }: { facts: BookFact[]; first?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? facts : facts.slice(0, first);
  return (
    <>
      <ul className="book-facts">
        {shown.map((fact) => (
          <li key={fact.id} className="book-fact">
            {showSummary(fact) && <p className="book-fact-summary">{fact.summary}</p>}
            {/* Сводка переписи (цитата = сама сводка): без кавычек, из переписей на сайт не идёт ни одно имя. */}
            {!censusSummary(fact) && <blockquote className="book-fact-quote">«{cleanQuote(fact.quote)}»</blockquote>}
            <small className="book-fact-source">{factSource(fact)}</small>
          </li>
        ))}
      </ul>
      {facts.length > first && (
        <Button variant="ghost" className="book-facts-more" onClick={() => setAll(!all)}>
          {all ? "Свернуть" : `Показать все (${facts.length})`}
        </Button>
      )}
    </>
  );
}

/** Отдельный блок «Переселения», «События»: заголовок и список. */
export function BookFactSection({ title, facts }: { title: string; facts: BookFact[] }) {
  if (!facts.length) return null;
  return (
    <section className="surname-section book-facts-section">
      <h2 className="section-title">{title}</h2>
      <BookFactList facts={facts} />
    </section>
  );
}

/** «Происхождение»: все версии источников рядом, у каждой своя цитата и страница; версии не сливаются. */
export function OriginSection({ facts }: { facts: BookFact[] }) {
  if (!facts.length) return null;
  return (
    <section className="surname-section book-facts-section origin-versions">
      <h2 className="section-title">Происхождение</h2>
      {facts.length > 1 && <p className="origin-note">Версий в источниках: {facts.length}. Показаны все, каждая со своей цитатой.</p>}
      <BookFactList facts={facts} first={4} />
    </section>
  );
}

/** «Родственные фамилии»: только родство, которое источник называет прямо; ссылка, подпись и цитата. */
export function KinshipSection({ links }: { links: KinLink[] }) {
  const [all, setAll] = useState(false);
  if (!links.length) return null;
  const shown = all ? links : links.slice(0, 6);
  return (
    <section className="surname-section kin-links">
      <h2 className="section-title">Родственные фамилии</h2>
      <ul className="kin-list">
        {shown.map((link) => (
          <li key={link.familyId} className="kin-item">
            <Link className="app-list-row kin-head" to="/surname/$slug" params={{ slug: link.slug }}>
              <Users aria-hidden="true" />
              <span className="list-copy">
                <strong>{link.name}</strong>
                <small>{link.label}</small>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
            <BookFactList facts={link.facts} first={1} />
          </li>
        ))}
      </ul>
      {links.length > 6 && (
        <Button variant="ghost" className="book-facts-more" onClick={() => setAll(!all)}>
          {all ? "Свернуть" : `Показать все (${links.length})`}
        </Button>
      )}
    </section>
  );
}
