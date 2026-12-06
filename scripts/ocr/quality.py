import re, pymorphy3
m = pymorphy3.MorphAnalyzer()
WORD = re.compile(r"[А-Яа-яЁёӔӕÆæ]+(?:-[А-Яа-яЁёӔӕÆæ]+)*")
cache = {}
def known(w):
    if w not in cache: cache[w] = m.word_is_known(w)
    return cache[w]
ABC = "абвгдежзийклмнопрстуфхцчшщъыьэюя"
near_cache = {}
def near(w):
    """Слово отличается от словарного одной буквой (замена, пропуск, лишняя): похоже на ошибку OCR."""
    if w not in near_cache:
        cands = set()
        for i in range(len(w) + 1):
            if i < len(w): cands.add(w[:i] + w[i+1:])
            for ch in ABC:
                if i < len(w): cands.add(w[:i] + ch + w[i+1:])
                cands.add(w[:i] + ch + w[i:])
        cands.discard(w)
        near_cache[w] = any(len(c) >= 3 and known(c) for c in cands)
    return near_cache[w]
def ok(w):
    return known(w) or all(known(p) for p in w.split("-"))
def score(text):
    """Доля нормальных русских слов среди русских: словарные слова (OpenCorpora) против слов с одной
    неверной буквой (длиной от 6, похожи на ошибку распознавания). Имена (с заглавной), осетинские слова
    и сокращения, не похожие на русские, в счёт не идут."""
    t = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", text)
    words = [w.lower().replace("ё", "е") for w in WORD.findall(t) if len(w) >= 3 and w[0].islower() and not re.search("[ӔӕÆæ]", w)]
    good = sum(1 for w in words if ok(w))
    bad = sum(1 for w in words if not ok(w) and len(w) >= 6 and near(w))
    return (good / (good + bad) if good + bad else None), good + bad
