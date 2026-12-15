import SwiftUI

// MARK: Bounce settings

/// How a tab's icon reacts when tapped. Set per tab; any new tab gets the effect by default.
struct TabBounce {
    enum Motion {
        /// Squash, pop up and stretch, then spring back.
        case hop
        /// Rock through these angles (degrees), ending on the last one with a spring.
        case tilt([Double])
    }

    var motion: Motion = .hop
    /// How far the icon lifts at the top of a hop, in points.
    var lift: CGFloat = 4
    /// Wait this long (seconds) after the tap before moving, e.g. a back figure that follows a front one.
    var delay: Double = 0
    /// The point the squash and tilt pivot on.
    var anchor: UnitPoint = .bottom

    /// The default: the whole icon (or its moving part) hops.
    static let hop = TabBounce()
    /// For tools and objects: the top wiggles.
    static let wiggle = TabBounce(motion: .tilt([-11, 9, -6, 3, 0]))
    /// For a book: the cover swings open a little, hinged on its spine.
    static let swing = TabBounce(motion: .tilt([-14, 4, 0]), anchor: .leading)
    /// For the back person of a people icon: hops 60 ms after the front.
    static let followHop = TabBounce(delay: 0.06)
}

// MARK: Icons

/// What a tab draws. A split icon keeps one part still and bounces the other;
/// an SF Symbol can't be split, so the whole symbol bounces.
enum TabGlyph {
    case symbol(String, selected: String)
    /// Both shapes are drawn in the same square: outlined when the tab is off, filled when on.
    case split(fixed: AnyShape, moving: AnyShape)

    /// Profile: the shoulders stay, the head hops.
    static let profile = TabGlyph.split(fixed: AnyShape(ProfileShoulders()), moving: AnyShape(ProfileHead()))
}

struct ProfileHead: Shape {
    func path(in r: CGRect) -> Path {
        Path(ellipseIn: CGRect(x: r.minX + r.width * 0.3, y: r.minY + r.height * 0.08, width: r.width * 0.4, height: r.height * 0.4))
    }
}

struct ProfileShoulders: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        let w = r.width, h = r.height
        p.move(to: CGPoint(x: r.minX + w * 0.12, y: r.minY + h * 0.92))
        p.addCurve(to: CGPoint(x: r.minX + w * 0.88, y: r.minY + h * 0.92),
                   control1: CGPoint(x: r.minX + w * 0.14, y: r.minY + h * 0.56),
                   control2: CGPoint(x: r.minX + w * 0.86, y: r.minY + h * 0.56))
        p.closeSubpath()
        return p
    }
}

// MARK: Tab bar

struct TabBarItem<ID: Hashable>: Identifiable {
    let id: ID
    let label: String
    let glyph: TabGlyph
    var bounce: TabBounce = .hop
    /// For split icons whose second part needs its own settings (e.g. `.followHop`).
    var movingBounce: TabBounce?
}

/// The app's bottom tab bar. Tapping a tab bounces its icon, swaps it to its filled version,
/// springs a pill highlight in behind it and plays a selection haptic. Tapping the current
/// tab bounces it again without changing screens. Reduce Motion turns the bounce off.
///
/// Put it below the screens in a VStack (never over them) so content always ends above it.
struct BouncyTabBar<ID: Hashable>: View {
    let items: [TabBarItem<ID>]
    @Binding var selection: ID
    var accent: Color = Light.purple
    var idle: Color = Light.sub

    @State private var bounces: [ID: Int] = [:]
    @State private var taps = 0

    var body: some View {
        HStack(spacing: 0) {
            ForEach(items) { item in
                BouncyTabButton(item: item, selected: item.id == selection, bounce: bounces[item.id, default: 0],
                                accent: accent, idle: idle) {
                    bounces[item.id, default: 0] += 1
                    taps += 1
                    if selection != item.id { selection = item.id }
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 4)
        .background(Light.bg.ignoresSafeArea())
        .sensoryFeedback(.selection, trigger: taps)
    }
}

private struct BouncyTabButton<ID: Hashable>: View {
    let item: TabBarItem<ID>
    let selected: Bool
    let bounce: Int
    let accent: Color
    let idle: Color
    let action: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Button(action: action) {
            ZStack {
                highlight
                glyph
                    .foregroundStyle(selected ? accent : idle)
                    .frame(width: 26, height: 26)
            }
            .frame(maxWidth: .infinity, minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.label)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    /// Springs in on the new tab, fades out on the old one.
    private var highlight: some View {
        Capsule()
            .fill(accent.opacity(0.14))
            .overlay(Capsule().strokeBorder(accent.opacity(0.22), lineWidth: 1))
            .frame(width: 64, height: 40)
            .scaleEffect(selected || reduceMotion ? 1 : 0.6)
            .opacity(selected ? 1 : 0)
            .animation(selected && !reduceMotion ? .spring(response: 0.32, dampingFraction: 0.62) : .easeOut(duration: 0.16),
                       value: selected)
            .accessibilityHidden(true)
    }

    @ViewBuilder private var glyph: some View {
        switch item.glyph {
        case let .symbol(outline, filled):
            Image(systemName: selected ? filled : outline)
                .font(.system(size: 22, weight: .semibold))
                .bounce(item.bounce, trigger: bounce)
        case let .split(fixed, moving):
            ZStack {
                part(fixed)
                part(moving).bounce(item.movingBounce ?? item.bounce, trigger: bounce)
            }
            .padding(1)
        }
    }

    @ViewBuilder private func part(_ shape: AnyShape) -> some View {
        if selected {
            shape.fill()
        } else {
            shape.stroke(style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
    }
}

// MARK: The bounce itself

private struct BounceValues {
    var scaleX: CGFloat = 1
    var scaleY: CGFloat = 1
    var y: CGFloat = 0
    var angle: Double = 0
}

private struct BounceEffect: ViewModifier {
    let bounce: TabBounce
    let trigger: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var settle: Spring { Spring(response: 0.38, dampingRatio: 0.55) }

    func body(content: Content) -> some View {
        // With Reduce Motion the trigger never changes, so nothing moves.
        content.keyframeAnimator(initialValue: BounceValues(), trigger: reduceMotion ? 0 : trigger) { view, v in
            view
                .scaleEffect(x: v.scaleX, y: v.scaleY, anchor: bounce.anchor)
                .rotationEffect(.degrees(v.angle), anchor: bounce.anchor)
                .offset(y: v.y)
        } keyframes: { _ in
            // The keyframe builder has no switch or loops, so every track is always there:
            // a hop keeps its angle at 0, a tilt keeps its scale at 1.
            let hop = isHop
            let t = tilt
            KeyframeTrack(\.scaleX) {
                LinearKeyframe(1, duration: bounce.delay)
                CubicKeyframe(hop ? 1.12 : 1, duration: 0.08)
                CubicKeyframe(hop ? 0.94 : 1, duration: 0.15)
                SpringKeyframe(1, duration: 0.25, spring: settle)
            }
            KeyframeTrack(\.scaleY) {
                LinearKeyframe(1, duration: bounce.delay)
                CubicKeyframe(hop ? 0.86 : 1, duration: 0.08)
                CubicKeyframe(hop ? 1.10 : 1, duration: 0.15)
                SpringKeyframe(1, duration: 0.25, spring: settle)
            }
            KeyframeTrack(\.y) {
                LinearKeyframe(0, duration: bounce.delay)
                CubicKeyframe(hop ? 1 : 0, duration: 0.08)
                CubicKeyframe(hop ? -bounce.lift : 0, duration: 0.15)
                SpringKeyframe(0, duration: 0.25, spring: settle)
            }
            KeyframeTrack(\.angle) {
                LinearKeyframe(0, duration: bounce.delay)
                CubicKeyframe(t.angles[0], duration: t.durations[0])
                CubicKeyframe(t.angles[1], duration: t.durations[1])
                CubicKeyframe(t.angles[2], duration: t.durations[2])
                CubicKeyframe(t.angles[3], duration: t.durations[3])
                SpringKeyframe(t.angles[4], duration: t.durations[4], spring: settle)
            }
        }
    }

    private var isHop: Bool { if case .hop = bounce.motion { return true } else { return false } }

    /// Up to five tilt steps over 0.48 s. Fewer steps are padded at the front with near-instant
    /// zeros, so the last step always settles with the spring.
    private var tilt: (angles: [Double], durations: [Double]) {
        guard case let .tilt(steps) = bounce.motion, !steps.isEmpty else {
            return ([0, 0, 0, 0, 0], [0.001, 0.001, 0.001, 0.001, 0.001])
        }
        let used = Array(steps.suffix(5))
        let pad = 5 - used.count
        let step = 0.48 / Double(used.count)
        return (Array(repeating: 0, count: pad) + used,
                Array(repeating: 0.001, count: pad) + Array(repeating: step, count: used.count))
    }
}

private extension View {
    func bounce(_ bounce: TabBounce, trigger: Int) -> some View {
        modifier(BounceEffect(bounce: bounce, trigger: trigger))
    }
}
