"""
Genera el JSON estático público de la landing a partir de data_information.sql.

Solo exporta contenido público (categorías/productos/info del restaurante).
No incluye colaboradores, clientes, pedidos ni datos sensibles.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / "data_information.sql"
OUT_PUBLIC = ROOT / "frontend" / "PaginaRestaurante" / "public" / "data" / "content.json"
OUT_SRC = ROOT / "frontend" / "PaginaRestaurante" / "src" / "data" / "content.json"


def split_sql_tuples(payload: str) -> list[str]:
    rows: list[str] = []
    buf: list[str] = []
    depth = 0
    in_str = False
    escape = False
    for ch in payload:
        if escape:
            buf.append(ch)
            escape = False
            continue
        if ch == "\\" and in_str:
            buf.append(ch)
            escape = True
            continue
        if ch == "'":
            in_str = not in_str
            buf.append(ch)
            continue
        if not in_str:
            if ch == "(":
                depth += 1
                if depth == 1:
                    buf = []
                    continue
            if ch == ")":
                depth -= 1
                if depth == 0:
                    rows.append("".join(buf))
                    buf = []
                    continue
        buf.append(ch)
    return rows


def split_fields(row: str) -> list[str]:
    fields: list[str] = []
    buf: list[str] = []
    in_str = False
    escape = False
    for ch in row + ",":
        if escape:
            buf.append(ch)
            escape = False
            continue
        if ch == "\\" and in_str:
            buf.append(ch)
            escape = True
            continue
        if ch == "'":
            in_str = not in_str
            continue
        if ch == "," and not in_str:
            fields.append("".join(buf))
            buf = []
            continue
        buf.append(ch)
    return fields


def sql_val(raw: str):
    value = raw.strip()
    if value == "NULL":
        return None
    return value


def extract_insert(text: str, table: str) -> str | None:
    match = re.search(rf"INSERT INTO `{table}` VALUES (.*?);", text, re.S)
    return match.group(1) if match else None


def build_restaurant() -> dict:
    return {
        "name": "Ikigai Sushi",
        "tagline": "la razón de ser en cada bocado.",
        "whatsapp": "522221627568",
        "address": [
            "Querétaro 10138",
            "Popular Emiliano Zapata",
            "72470 Heroica Puebla de Zaragoza, Pue.",
        ],
        "mapsUrl": (
            "https://www.google.com/maps/dir/18.9976336,-98.2345491/Ikigai+sushi,"
            "+Quer%C3%A9taro+10138,+Popular+Emiliano+Zapata,+72470+Heroica+Puebla+de+Zaragoza,+Pue./"
            "@18.9975724,-98.2370897,17z/data=!3m1!4b1!4m9!4m8!1m1!4e1!1m5!1m1!"
            "1s0x85cfb9c0fe3dd103:0x507c3a77c91bf5b7!2m2!1d-98.234477!2d18.9975112?entry=ttu"
        ),
        "mapsEmbed": (
            "https://www.google.com/maps?q=Ikigai%20sushi,%20Quer%C3%A9taro%2010138,"
            "%20Popular%20Emiliano%20Zapata,%2072470%20Heroica%20Puebla%20de%20Zaragoza,"
            "%20Pue.&output=embed"
        ),
        "hours": [
            {"day": "LUNES", "hours": "CERRADO"},
            {"day": "MARTES", "hours": "12:00 p.m. a 7:00 p.m."},
            {"day": "MIÉRCOLES", "hours": "12:00 p.m. a 7:00 p.m."},
            {"day": "JUEVES", "hours": "12:00 p.m. a 7:00 p.m."},
            {"day": "VIERNES", "hours": "12:00 p.m. a 7:00 p.m."},
            {"day": "SÁBADO", "hours": "12:00 p.m. a 7:00 p.m."},
            {"day": "DOMINGO", "hours": "12:00 p.m. a 7:00 p.m."},
        ],
        "presentation": [
            "En Japón, ikigai significa “la razón de ser”, aquello que nos impulsa a levantarnos cada día con propósito y pasión.",
            "Así nació Ikigai Sushi: una familia unida por el deseo de ofrecer experiencias auténticas, donde cada sabor refleja dedicación, armonía y el arte de disfrutar la vida.",
        ],
        "motto": "“Ikigai Sushi: la razón de ser en cada bocado.”",
    }


def main() -> None:
    if not SQL.exists():
        raise SystemExit(f"No se encontró {SQL}")

    text = SQL.read_text(encoding="utf-8", errors="replace")

    cats_payload = extract_insert(text, "categoria")
    if not cats_payload:
        raise SystemExit("No se encontró INSERT de categoria")

    categorias = []
    for row in split_sql_tuples(cats_payload):
        fields = split_fields(row)
        tipo = sql_val(fields[3])
        if tipo != "producto":
            continue
        categorias.append(
            {
                "id_categoria": int(fields[0]),
                "nombre": sql_val(fields[1]),
                "descripcion": sql_val(fields[2]) or "",
                "tipo_categoria": tipo,
            }
        )

    cat_map = {c["id_categoria"]: c["nombre"] for c in categorias}

    prods_payload = extract_insert(text, "productos")
    if not prods_payload:
        raise SystemExit("No se encontró INSERT de productos")

    productos = []
    for row in split_sql_tuples(prods_payload):
        fields = split_fields(row)
        estatus = int(fields[6])
        if estatus != 1:
            continue
        id_categoria = int(fields[1])
        productos.append(
            {
                "id_producto": int(fields[0]),
                "id_categoria": id_categoria,
                "categoria_nombre": cat_map.get(id_categoria, ""),
                "nombre": sql_val(fields[3]),
                "descripcion": sql_val(fields[4]) or "",
                "precio": float(fields[5]),
                "estatus": estatus,
                "imagen_url": sql_val(fields[8]) or "",
            }
        )

    content = {
        "version": 1,
        "source": "data_information.sql",
        "restaurant": build_restaurant(),
        "destacadosIds": [1, 10, 22],
        "categorias": categorias,
        "productos": productos,
    }

    payload = json.dumps(content, ensure_ascii=False, indent=2) + "\n"
    for out in (OUT_PUBLIC, OUT_SRC):
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(payload, encoding="utf-8")
        print(f"Wrote {out}")

    print(f"{len(categorias)} categorias, {len(productos)} productos activos")


if __name__ == "__main__":
    main()
