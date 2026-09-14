"""Reading a PDF that was drawn one letter at a time. No network, no database."""

import asyncio
import io

from starlette.datastructures import Headers, UploadFile

from app.services.resume import (
    LAYOUT_DRIFT,
    close_letter_gaps,
    extract_text,
    looks_spaced_out,
)

NAME = "John Smith"
HEADING = "EXPERIENCE"
SKILLS = "Python, SQL, AWS"
BULLET = "Led the search ranking rewrite"
COURSEWORK = (
    "Relevant Coursework: Machine Learning, Artificial Intelligence, Natural Language"
)


def draw(items: list[tuple[str, float, float]]) -> bytes:
    """A one page PDF that shows each item at the position given, in Helvetica."""
    ops = ["BT", "/F1 11 Tf"]
    for text, x, y in items:
        shown = text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
        ops.append(f"1 0 0 1 {x:.2f} {y:.2f} Tm ({shown}) Tj")
    ops.append("ET")
    content = "\n".join(ops).encode("latin-1")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream",
    ]

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{number} 0 obj\n".encode() + body + b"\nendobj\n")
    table = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n".encode())
    out.write(b"0000000000 65535 f \n")
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{table}\n%%EOF\n".encode()
    )
    return out.getvalue()


def glyph_items(line: str, y: float, letter: float = 11.0, space: float = 14.0):
    """A Canva export: every character is its own draw, the word space included.

    The reader sees the drawn space as well as the jump in position, so a word gap
    arrives one space wider than a letter gap.
    """
    x = 60.0
    for character in line:
        yield character, x, y
        x += space if character == " " else letter


def positional_items(line: str, y: float, letter: float = 11.0, space: float = 14.0):
    """The same type, with the word space left out of the stream. Nothing but the
    position says where a word ended."""
    x = 60.0
    for word in line.split(" "):
        for character in word:
            yield character, x, y
            x += letter
        x += space


def per_glyph(lines: list[str]) -> bytes:
    items = []
    for index, line in enumerate(lines):
        items.extend(glyph_items(line, 700.0 - 40.0 * index))
    return draw(items)


def per_line(lines: list[str]) -> bytes:
    """The ordinary case: one draw for the whole line."""
    return draw([(line, 60.0, 700.0 - 40.0 * index) for index, line in enumerate(lines)])


def read(raw: bytes) -> str:
    upload = UploadFile(
        filename="resume.pdf",
        file=io.BytesIO(raw),
        headers=Headers({"content-type": "application/pdf"}),
    )
    return asyncio.run(extract_text(upload))


def test_a_pdf_drawn_one_letter_at_a_time_comes_back_as_words():
    text = read(per_glyph([NAME, HEADING, SKILLS, BULLET]))
    assert text.split("\n") == [NAME, HEADING, SKILLS, BULLET]


def test_a_long_wrapped_line_of_a_real_export_comes_back_as_words():
    """The line a Canva resume arrived as: every letter loose, every word gap one
    space wider. Punctuation has to stay attached to the word it followed."""
    text = read(per_glyph([COURSEWORK, SKILLS]))
    assert text.split("\n") == [COURSEWORK, SKILLS]


def test_a_template_that_never_draws_the_word_space_is_read_by_position():
    """Nothing in the stream says where a word ended, so the page is read again by
    position, where a word gap is still wider than a letter gap."""
    items = []
    for index, line in enumerate([NAME, HEADING, SKILLS, BULLET]):
        items.extend(positional_items(line, 700.0 - 40.0 * index))

    assert read(draw(items)).split("\n") == [NAME, HEADING, SKILLS, BULLET]


def test_an_ordinary_pdf_is_handed_back_untouched():
    lines = [NAME, HEADING, SKILLS, BULLET]
    assert read(per_line(lines)).split("\n") == lines


def test_only_the_spaced_out_lines_of_a_page_are_rebuilt():
    """The common template: display type is tracked per glyph, the bullets are not.
    Rebuilding the whole page from positions would re-cut lines that read fine."""
    body = [BULLET, "Ran A/B tests on C and R for the pricing team"]
    items = list(glyph_items(NAME, 700.0)) + list(glyph_items(HEADING, 660.0))
    items += [(line, 60.0, 620.0 - 20.0 * index) for index, line in enumerate(body)]

    assert read(draw(items)).split("\n") == [NAME, HEADING, *body]


def test_loose_letters_in_a_readable_line_are_left_alone():
    """Single letter tokens are normal on a skills line. Gluing them loses the meaning."""
    assert not looks_spaced_out("Ran A/B tests on C and R")
    assert not looks_spaced_out("Led the search ranking rewrite for marketplace listings")
    assert not looks_spaced_out("Languages: C, R, Go, and Python")


def test_a_short_run_of_capitals_is_not_a_spaced_out_line():
    """An acronym a reader spaced out on purpose stays as they wrote it."""
    assert not looks_spaced_out("U S A")
    assert not looks_spaced_out("M S in Computer Science")


def test_a_line_of_single_letters_is_spaced_out():
    assert looks_spaced_out("E x p e r i e n c e")
    assert looks_spaced_out("J o h n S m i t h")
    assert looks_spaced_out("P y t h o n , S Q L , A W S")


def test_one_space_wider_is_a_word_boundary_in_the_default_read():
    """What a Canva export actually gives back: letters one space apart, and the
    drawn word space adding a second."""
    assert close_letter_gaps("J o h n  S m i t h") == "John Smith"
    assert close_letter_gaps("M c K i n s e y  D i g i t a l") == "McKinsey Digital"


def test_a_laid_out_line_allows_a_gap_to_drift_inside_a_word():
    """Layout mode rounds glyphs onto a grid, so one space of slack is not a word
    boundary. Cutting there would split a name in half."""
    assert close_letter_gaps("J o  h n       S m i t h", LAYOUT_DRIFT) == "John Smith"
    assert (
        close_letter_gaps("P y  t h o  n  ,       S QL ,       A W S", LAYOUT_DRIFT)
        == "Python, SQL, AWS"
    )
    assert close_letter_gaps("M c K i n s e y  D i g i t a l", LAYOUT_DRIFT) == "McKinseyDigital"


def test_a_line_holding_one_word_joins_whole():
    assert close_letter_gaps("E x p e r i e n c e") == "Experience"
    assert close_letter_gaps("E X P E R I  E N C E", LAYOUT_DRIFT) == "EXPERIENCE"
