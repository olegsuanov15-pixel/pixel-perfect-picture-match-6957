import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cleanQuote, factSource, showSummary, type BookFact } from "@/lib/book-facts";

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
            <blockquote className="book-fact-quote">«{cleanQuote(fact.quote)}»</blockquote>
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
