//! Rectangles in physical pixels of the virtual desktop. Pure.

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rect { pub x: i32, pub y: i32, pub w: i32, pub h: i32 }

impl Rect {
    pub const fn new(x: i32, y: i32, w: i32, h: i32) -> Self { Rect { x, y, w, h } }
    pub fn right(&self) -> i32 { self.x + self.w }
    pub fn bottom(&self) -> i32 { self.y + self.h }

    pub fn intersect(&self, o: &Rect) -> Option<Rect> {
        let (x, y) = (self.x.max(o.x), self.y.max(o.y));
        let (r, b) = (self.right().min(o.right()), self.bottom().min(o.bottom()));
        (r > x && b > y).then(|| Rect::new(x, y, r - x, b - y))
    }

    pub fn area(&self) -> i64 { self.w as i64 * self.h as i64 }
}

/// True when every pixel of `r` is on some monitor. Mirrored monitors count once.
pub fn covered(r: &Rect, monitors: &[Rect]) -> bool {
    let mut seen: Vec<Rect> = Vec::new();
    for m in monitors { if !seen.contains(m) { seen.push(*m); } }
    seen.iter().filter_map(|m| m.intersect(r)).map(|i| i.area()).sum::<i64>() >= r.area()
}

/// Window rect to ask for so that its `measured` part (what is visible, or only the inside) becomes `want`, given both
/// rects now. Windows 10 and 11 keep invisible resize borders inside the window rect.
pub fn outer_for(want: &Rect, outer: &Rect, measured: &Rect) -> Rect {
    Rect::new(
        want.x - (measured.x - outer.x),
        want.y - (measured.y - outer.y),
        want.w + (outer.w - measured.w),
        want.h + (outer.h - measured.h),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coverage_across_monitors() {
        let m = [Rect::new(0, 0, 3840, 2160), Rect::new(-1920, 0, 1920, 1080)];
        assert!(covered(&Rect::new(480, 180, 2880, 1800), &m));
        assert!(covered(&Rect::new(-100, 0, 200, 1000), &m)); // across both
        assert!(!covered(&Rect::new(-100, 0, 200, 1100), &m)); // under the small one
        assert!(!covered(&Rect::new(1000, 0, 2880, 100), &m));
        assert!(!covered(&Rect::new(3700, 0, 200, 100), &[m[0], m[0]])); // mirrored: not twice
    }

    #[test]
    fn invisible_borders_are_added_back() {
        let outer = Rect::new(100, 100, 800, 600);
        let visible = Rect::new(111, 100, 778, 589); // 11 px left, right and bottom at 150 %
        let ask = outer_for(&Rect::new(480, 180, 2880, 1800), &outer, &visible);
        assert_eq!(ask, Rect::new(469, 180, 2902, 1811));
    }
}
