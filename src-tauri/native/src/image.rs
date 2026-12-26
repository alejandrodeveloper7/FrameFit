//! Pixel work on captures: transparency, background color, PNG. Pure.

use crate::geometry::Rect;

/// RGBA, 8 bits, rows top to bottom.
#[derive(Clone)]
pub struct Image { pub w: usize, pub h: usize, pub px: Vec<u8> }

/// Transparent picture from the same shot over black and over white.
/// `windows` are the placed windows, relative to the picture, with their corner radius (0 = square). Away from their
/// corners they are always opaque, so an animation between the two shots cannot punch holes in them.
pub fn cut_out(black: Image, white: &Image, windows: &[(Rect, i32)]) -> Image {
    let mut out = black;
    let (w, h) = (out.w as i32, out.h as i32);
    for y in 0..h {
        // Opaque spans of this row.
        let spans: Vec<(i32, i32)> = windows.iter().filter(|(r, _)| y >= r.y && y < r.bottom()).map(|(r, radius)| {
            let near = y < r.y + radius || y >= r.bottom() - radius;
            if near { (r.x + radius, r.right() - radius) } else { (r.x, r.right()) }
        }).collect();
        for x in 0..w {
            let i = (y as usize * out.w + x as usize) * 4;
            if spans.iter().any(|(a, b)| x >= *a && x < *b) { out.px[i + 3] = 255; continue; }
            let diff = (0..3).map(|c| white.px[i + c].saturating_sub(out.px[i + c]) as u32).sum::<u32>();
            let a = 255 - (diff + 1) / 3;
            for c in 0..3 { out.px[i + c] = if a == 0 { 0 } else { (out.px[i + c] as u32 * 255 / a).min(255) as u8 }; }
            out.px[i + 3] = a as u8;
        }
    }
    for (r, radius) in windows { clean_corners(&mut out, r, *radius); }
    out
}

/// Where a window corner is also a corner of the picture, drop the bit of window shadow outside the curve.
fn clean_corners(img: &mut Image, r: &Rect, radius: i32) {
    let (w, h) = (img.w as i32, img.h as i32);
    let rad = radius as f32;
    for (right, bottom) in [(false, false), (true, false), (false, true), (true, true)] {
        let fits = (if right { r.right() == w } else { r.x == 0 }) && (if bottom { r.bottom() == h } else { r.y == 0 });
        if !fits || radius > w || radius > h { continue; }
        for j in 0..radius {
            for i in 0..radius {
                // Distance from the curve's center to the closest point of the pixel.
                let (dx, dy) = (rad - (i + 1) as f32, rad - (j + 1) as f32);
                if dx * dx + dy * dy < rad * rad { continue; }
                let (x, y) = (if right { w - 1 - i } else { i }, if bottom { h - 1 - j } else { j });
                let p = (y as usize * img.w + x as usize) * 4;
                if img.px[p + 3] < 200 { img.px[p..p + 4].fill(0); }
            }
        }
    }
}

/// Put a solid color behind a transparent picture.
pub fn over(mut img: Image, color: [u8; 3]) -> Image {
    for p in img.px.chunks_exact_mut(4) {
        let a = p[3] as u32;
        for c in 0..3 { p[c] = ((p[c] as u32 * a + color[c] as u32 * (255 - a) + 127) / 255) as u8; }
        p[3] = 255;
    }
    img
}

pub fn is_opaque(img: &Image) -> bool { img.px.chunks_exact(4).all(|p| p[3] == 255) }

/// PNG bytes. Opaque pictures are written as RGB, which every tool takes and is smaller.
pub fn to_png(img: &Image) -> Result<Vec<u8>, String> {
    let opaque = is_opaque(img);
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, img.w as u32, img.h as u32);
    e.set_color(if opaque { png::ColorType::Rgb } else { png::ColorType::Rgba });
    e.set_depth(png::BitDepth::Eight);
    e.set_source_srgb(png::SrgbRenderingIntent::Perceptual);
    let mut w = e.write_header().map_err(|e| e.to_string())?;
    if opaque {
        let rgb: Vec<u8> = img.px.chunks_exact(4).flat_map(|p| [p[0], p[1], p[2]]).collect();
        w.write_image_data(&rgb)
    } else {
        w.write_image_data(&img.px)
    }.map_err(|e| e.to_string())?;
    w.finish().map_err(|e| e.to_string())?;
    Ok(out)
}

/// Smaller copy for the preview, averaged, at most `max` pixels on its long side.
pub fn thumbnail(img: &Image, max: usize) -> Image {
    let long = img.w.max(img.h).max(1);
    if long <= max { return img.clone(); }
    let (w, h) = ((img.w * max / long).max(1), (img.h * max / long).max(1));
    let mut px = Vec::with_capacity(w * h * 4);
    for y in 0..h {
        let (y0, y1) = (y * img.h / h, ((y + 1) * img.h / h).max(y * img.h / h + 1));
        for x in 0..w {
            let (x0, x1) = (x * img.w / w, ((x + 1) * img.w / w).max(x * img.w / w + 1));
            let (mut sum, mut alpha) = ([0u64; 3], 0u64);
            for sy in y0..y1 {
                for sx in x0..x1 {
                    let i = (sy * img.w + sx) * 4;
                    let a = img.px[i + 3] as u64;
                    for c in 0..3 { sum[c] += img.px[i + c] as u64 * a; }
                    alpha += a;
                }
            }
            for s in sum { px.push((s / alpha.max(1)) as u8); }
            px.push((alpha / ((y1 - y0) * (x1 - x0)) as u64) as u8);
        }
    }
    Image { w, h, px }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fill(w: usize, h: usize, p: [u8; 4]) -> Image { Image { w, h, px: p.repeat(w * h) } }
    fn at(i: &Image, x: usize, y: usize) -> [u8; 4] { i.px[(y * i.w + x) * 4..][..4].try_into().unwrap() }

    #[test]
    fn recovers_color_and_alpha() {
        // A 50 % red pixel: 128,0,0 over black and 255,127,127 over white.
        let out = cut_out(fill(1, 1, [128, 0, 0, 255]), &fill(1, 1, [255, 127, 127, 255]), &[]);
        let p = at(&out, 0, 0);
        assert!((p[3] as i32 - 128).abs() <= 1 && p[0] >= 254 && p[1] == 0, "{p:?}");
        // Nothing there, and something solid.
        assert_eq!(at(&cut_out(fill(1, 1, [0, 0, 0, 255]), &fill(1, 1, [255; 4]), &[]), 0, 0), [0, 0, 0, 0]);
        assert_eq!(at(&cut_out(fill(1, 1, [9, 8, 7, 255]), &fill(1, 1, [9, 8, 7, 255]), &[]), 0, 0), [9, 8, 7, 255]);
    }

    #[test]
    fn windows_stay_opaque_when_they_change_between_shots() {
        let win = [(Rect::new(0, 0, 20, 20), 6)];
        let out = cut_out(fill(20, 20, [0, 0, 0, 255]), &fill(20, 20, [255; 4]), &win);
        assert_eq!(at(&out, 10, 0)[3], 255);
        assert_eq!(at(&out, 0, 10)[3], 255);
        assert_eq!(at(&out, 0, 0)[3], 0);
        assert_eq!(at(&out, 19, 19)[3], 0);
    }

    #[test]
    fn shadow_is_dropped_only_in_the_corners_of_the_picture() {
        // Shadow everywhere outside: 20 % black.
        let shot = |inset: i32| {
            let win = [(Rect::new(inset, inset, 40 - 2 * inset, 40 - 2 * inset), 8)];
            cut_out(fill(40, 40, [0, 0, 0, 255]), &fill(40, 40, [204, 204, 204, 255]), &win)
        };
        assert_eq!(at(&shot(0), 0, 0)[3], 0);
        assert_eq!(at(&shot(0), 39, 39)[3], 0);
        assert_eq!(at(&shot(10), 10, 10)[3], 51);
        assert_eq!(at(&shot(10), 0, 0)[3], 51);
    }

    #[test]
    fn square_windows_keep_their_corners() {
        let same = fill(20, 20, [40, 50, 60, 255]);
        assert!(is_opaque(&cut_out(same.clone(), &same, &[(Rect::new(0, 0, 20, 20), 8)])));
    }

    #[test]
    fn background_and_png_and_thumbnail() {
        let flat = over(fill(4, 4, [255, 0, 0, 0]), [1, 2, 3]);
        assert_eq!(at(&flat, 0, 0), [1, 2, 3, 255]);
        for (img, color) in [(flat, png::ColorType::Rgb), (fill(4, 4, [1, 2, 3, 100]), png::ColorType::Rgba)] {
            let bytes = to_png(&img).unwrap();
            let mut r = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().unwrap();
            assert_eq!((r.info().width, r.info().height, r.info().color_type), (4, 4, color));
            let mut buf = vec![0; r.output_buffer_size().unwrap()];
            r.next_frame(&mut buf).unwrap();
            assert_eq!(&buf[..3], &[1, 2, 3]);
        }
        let t = thumbnail(&fill(2880, 1800, [10, 20, 30, 255]), 320);
        assert_eq!((t.w, t.h, at(&t, 319, 199)), (320, 200, [10, 20, 30, 255]));
    }
}
