from __future__ import annotations

from pathlib import Path
import pymupdf as fitz

SAMPLE_CATALOG = [
    {
        "id": "modern_1br_loft",
        "title": "Modern 1BR City Loft",
        "subtitle": "Open Living + Primary Bedroom + Kitchen + Bath (~720 sq ft)",
        "filename": "modern_1br_loft.pdf",
    },
    {
        "id": "family_2br_apartment",
        "title": "Corner 2BR Family Apartment",
        "subtitle": "Spacious Living + 2 Bedrooms + Kitchen + Bath + Hall (~1,080 sq ft)",
        "filename": "family_2br_apartment.pdf",
    },
    {
        "id": "executive_3br_residence",
        "title": "Executive 3BR Residence",
        "subtitle": "Great Room + 3 Bedrooms + Kitchen + 2 Baths + Foyer (~1,520 sq ft)",
        "filename": "executive_3br_residence.pdf",
    },
]


def ensure_sample_pdfs(samples_dir: Path) -> dict[str, Path]:
    """
    Generates crisp architectural 2D floor plan vector PDFs on disk so the user can test
    the full PDF -> 2D Vector -> 3D glTF pipeline immediately or download & re-upload them.
    Scale used during drawing: 16 PDF points = 1 foot.
    """
    samples_dir.mkdir(parents=True, exist_ok=True)
    paths: dict[str, Path] = {}

    p1 = samples_dir / "modern_1br_loft.pdf"
    _build_1br_loft_pdf(p1)
    paths["modern_1br_loft"] = p1

    p2 = samples_dir / "family_2br_apartment.pdf"
    _build_2br_apartment_pdf(p2)
    paths["family_2br_apartment"] = p2

    p3 = samples_dir / "executive_3br_residence.pdf"
    _build_3br_residence_pdf(p3)
    paths["executive_3br_residence"] = p3

    return paths


class _ArchPdfBuilder:
    def __init__(self, width_ft: float, depth_ft: float, scale: float = 18.0, margin: float = 54.0):
        self.scale = scale
        self.margin = margin
        self.doc = fitz.open()
        pw = width_ft * scale + margin * 2
        ph = depth_ft * scale + margin * 2
        self.page = self.doc.new_page(width=pw, height=ph)
        self.wall_t = 0.55 * scale

    def pt(self, x_ft: float, y_ft: float) -> fitz.Point:
        return fitz.Point(self.margin + x_ft * self.scale, self.margin + y_ft * self.scale)

    def wall_h(self, x0_ft: float, x1_ft: float, y_ft: float, gaps: list[tuple[float, float, str]] | None = None):
        """Draws a thick horizontal architectural wall with optional ('door'|'window') gaps."""
        gaps = sorted(gaps or [], key=lambda g: g[0])
        cur = x0_ft
        half = (self.wall_t * 0.5) / self.scale
        for g0, g1, kind in gaps:
            if g0 > cur:
                self._filled_rect(cur - half, y_ft - half, g0, y_ft + half, (0.08, 0.1, 0.14))
            if kind == "window":
                self._window_symbol_h(g0, g1, y_ft, half)
            elif kind == "door":
                self._door_symbol_h(g0, g1, y_ft)
            cur = g1
        if x1_ft > cur:
            self._filled_rect(cur, y_ft - half, x1_ft + half, y_ft + half, (0.08, 0.1, 0.14))

    def wall_v(self, x_ft: float, y0_ft: float, y1_ft: float, gaps: list[tuple[float, float, str]] | None = None):
        """Draws a thick vertical architectural wall with optional ('door'|'window') gaps."""
        gaps = sorted(gaps or [], key=lambda g: g[0])
        cur = y0_ft
        half = (self.wall_t * 0.5) / self.scale
        for g0, g1, kind in gaps:
            if g0 > cur:
                self._filled_rect(x_ft - half, cur - half, x_ft + half, g0, (0.08, 0.1, 0.14))
            if kind == "window":
                self._window_symbol_v(x_ft, g0, g1, half)
            elif kind == "door":
                self._door_symbol_v(x_ft, g0, g1)
            cur = g1
        if y1_ft > cur:
            self._filled_rect(x_ft - half, cur, x_ft + half, y1_ft + half, (0.08, 0.1, 0.14))

    def label(self, x_ft: float, y_ft: float, title: str, dims: str):
        p = self.pt(x_ft, y_ft)
        rect = fitz.Rect(p.x - 75, p.y - 18, p.x + 75, p.y + 22)
        self.page.insert_textbox(
            rect,
            f"{title}\n{dims}",
            fontsize=9.5,
            fontname="helv",
            color=(0.22, 0.26, 0.32),
            align=fitz.TEXT_ALIGN_CENTER,
        )

    def _filled_rect(self, x0: float, y0: float, x1: float, y1: float, rgb: tuple[float, float, float]):
        p0, p1 = self.pt(x0, y0), self.pt(x1, y1)
        self.page.draw_rect(fitz.Rect(p0.x, p0.y, p1.x, p1.y), color=rgb, fill=rgb, width=0.5)

    def _window_symbol_h(self, x0: float, x1: float, y: float, half: float):
        # Architectural cyan-tinted double-glazed window lines
        c_fill = (0.72, 0.90, 0.98)
        c_line = (0.05, 0.48, 0.72)
        self._filled_rect(x0, y - half * 0.75, x1, y + half * 0.75, c_fill)
        self.page.draw_line(self.pt(x0, y - half * 0.35), self.pt(x1, y - half * 0.35), color=c_line, width=1.2)
        self.page.draw_line(self.pt(x0, y + half * 0.35), self.pt(x1, y + half * 0.35), color=c_line, width=1.2)

    def _window_symbol_v(self, x: float, y0: float, y1: float, half: float):
        c_fill = (0.72, 0.90, 0.98)
        c_line = (0.05, 0.48, 0.72)
        self._filled_rect(x - half * 0.75, y0, x + half * 0.75, y1, c_fill)
        self.page.draw_line(self.pt(x - half * 0.35, y0), self.pt(x - half * 0.35, y1), color=c_line, width=1.2)
        self.page.draw_line(self.pt(x + half * 0.35, y0), self.pt(x + half * 0.35, y1), color=c_line, width=1.2)

    def _door_symbol_h(self, x0: float, x1: float, y: float):
        # Subtle amber threshold + neutral architectural swing leaf line
        span = x1 - x0
        self._filled_rect(x0, y - 0.16, x1, y + 0.16, (0.86, 0.56, 0.24))
        self.page.draw_line(self.pt(x0, y), self.pt(x0, y + span * 0.85), color=(0.38, 0.42, 0.48), width=1.1)

    def _door_symbol_v(self, x: float, y0: float, y1: float):
        span = y1 - y0
        self._filled_rect(x - 0.16, y0, x + 0.16, y1, (0.86, 0.56, 0.24))
        self.page.draw_line(self.pt(x, y0), self.pt(x + span * 0.85, y0), color=(0.38, 0.42, 0.48), width=1.1)

    def save(self, out_path: Path):
        self.doc.save(str(out_path))
        self.doc.close()


def _build_1br_loft_pdf(path: Path) -> None:
    # 30 ft wide x 24 ft deep = 720 sq ft
    b = _ArchPdfBuilder(30.0, 24.0)
    # Exterior walls
    b.wall_h(0, 30, 0, gaps=[(4.5, 10.5, "window"), (19.5, 25.5, "window")])
    b.wall_h(0, 30, 24, gaps=[(7.0, 10.2, "door"), (20.0, 25.0, "window")])
    b.wall_v(0, 0, 24, gaps=[(6.0, 11.5, "window")])
    b.wall_v(30, 0, 24, gaps=[(4.5, 9.5, "window")])

    # Interior partitions: left side Living Room (17x15) + Kitchen (17x9); right side Primary Bedroom (13x15) + Bath (13x9)
    b.wall_v(17, 0, 24, gaps=[(10.5, 13.5, "door"), (18.5, 21.3, "door")])
    b.wall_h(0, 17, 15, gaps=[(5.5, 10.5, "door")])
    b.wall_h(17, 30, 15)

    b.label(8.5, 7.5, "Living Room", "17' x 15'")
    b.label(8.5, 19.5, "Kitchen", "17' x 9'")
    b.label(23.5, 7.5, "Primary Bedroom", "13' x 15'")
    b.label(23.5, 19.5, "Bathroom", "13' x 9'")
    b.save(path)


def _build_2br_apartment_pdf(path: Path) -> None:
    # 36 ft wide x 30 ft deep = 1,080 sq ft
    b = _ArchPdfBuilder(36.0, 30.0)
    b.wall_h(0, 36, 0, gaps=[(4.0, 11.0, "window"), (23.5, 30.5, "window")])
    b.wall_h(0, 36, 30, gaps=[(5.0, 10.0, "window"), (16.4, 19.6, "door"), (25.5, 31.5, "window")])
    b.wall_v(0, 0, 30, gaps=[(5.0, 11.0, "window"), (20.5, 25.5, "window")])
    b.wall_v(36, 0, 30, gaps=[(5.0, 10.5, "window"), (20.0, 25.5, "window")])

    # Top-left Living Room (20x17), Top-right Primary Bedroom (16x17)
    b.wall_v(20, 0, 17)
    b.wall_h(0, 20, 17, gaps=[(14.8, 18.0, "door")])
    b.wall_h(20, 36, 17, gaps=[(20.4, 23.1, "door")])

    # Bottom band (y=17..30): Kitchen (0..14), Entry Hallway (14..23.5), Bedroom 2 & Bathroom (23.5..36)
    b.wall_v(14, 17, 30, gaps=[(21.0, 24.2, "door")])
    b.wall_v(23.5, 17, 30, gaps=[(18.3, 21.1, "door"), (25.0, 28.0, "door")])
    b.wall_h(23.5, 36, 22.5)

    b.label(10.0, 8.5, "Living Room", "20' x 17'")
    b.label(28.0, 8.5, "Primary Bedroom", "16' x 17'")
    b.label(7.0, 23.5, "Kitchen", "14' x 13'")
    b.label(18.8, 23.5, "Hallway", "9.5' x 13'")
    b.label(29.8, 19.8, "Bathroom", "12.5' x 5.5'")
    b.label(29.8, 26.2, "Bedroom 2", "12.5' x 7.5'")
    b.save(path)


def _build_3br_residence_pdf(path: Path) -> None:
    # 44 ft wide x 34 ft deep = 1,496 sq ft
    b = _ArchPdfBuilder(44.0, 34.0)
    b.wall_h(0, 44, 0, gaps=[(5.0, 13.0, "window"), (22.0, 27.0, "window"), (33.5, 39.5, "window")])
    b.wall_h(0, 44, 34, gaps=[(5.0, 10.5, "window"), (19.5, 22.8, "door"), (28.0, 32.5, "window"), (36.5, 41.0, "window")])
    b.wall_v(0, 0, 34, gaps=[(6.0, 12.5, "window"), (23.0, 28.5, "window")])
    b.wall_v(44, 0, 34, gaps=[(5.0, 11.0, "window"), (23.0, 28.5, "window")])

    # Left wing: Living Room (0..18, 0..20) + Kitchen (0..18, 20..34)
    b.wall_v(18, 0, 34, gaps=[(13.5, 17.0, "door"), (24.5, 27.8, "door")])
    b.wall_h(0, 18, 20, gaps=[(7.0, 11.5, "door")])

    # Central spine: Top Bath (18..28, 0..12), Central Hallway (18..44, 12..20), Bottom Foyer/Hall (18..25, 20..34)
    b.wall_v(28, 0, 12)
    b.wall_h(18, 28, 12, gaps=[(21.5, 24.3, "door")])
    b.wall_h(28, 44, 12, gaps=[(30.5, 33.5, "door")])
    b.wall_h(18, 44, 20, gaps=[(20.0, 23.2, "door"), (27.0, 30.0, "door"), (36.5, 39.5, "door")])

    # Bottom-right bedrooms: Bedroom 2 (25..34.5, 20..34) & Bedroom 3 (34.5..44, 20..34)
    b.wall_v(25, 20, 34, gaps=[(25.5, 28.5, "door")])
    b.wall_v(34.5, 20, 34)

    b.label(9.0, 10.0, "Living Room", "18' x 20'")
    b.label(9.0, 27.0, "Kitchen", "18' x 14'")
    b.label(23.0, 6.0, "Bathroom", "10' x 12'")
    b.label(36.0, 6.0, "Primary Bedroom", "16' x 12'")
    b.label(31.0, 16.0, "Hallway", "26' x 8'")
    b.label(21.5, 27.0, "Entry Foyer", "7' x 14'")
    b.label(29.8, 27.0, "Bedroom 2", "9.5' x 14'")
    b.label(39.2, 27.0, "Bedroom 3", "9.5' x 14'")
    b.save(path)
