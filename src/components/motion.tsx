"use client";
import { AnimatePresence, MotionConfig, animate, motion, useReducedMotion, type HTMLMotionProps, type Transition } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

/** Shared easing/springs so every surface moves the same way. */
export const ease = [0.22, 1, 0.36, 1] as const;
export const spring: Transition = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 };
export const softSpring: Transition = { type: "spring", stiffness: 260, damping: 30 };

/** Honors the OS "reduce motion" setting for every animation in the app. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.35, ease }}>
      {children}
    </MotionConfig>
  );
}

export function FadeIn({ delay = 0, y = 10, ...rest }: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return <motion.div initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease, delay }} {...rest} />;
}

const listVariants = { hidden: {}, show: { transition: { staggerChildren: 0.045, delayChildren: 0.04 } } };
const itemVariants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease } },
};

/** A list whose children fade up one after another. Use with StaggerItem. */
export function Stagger({ as = "ul", inView = false, ...rest }: HTMLMotionProps<"ul"> & { as?: "ul" | "div" | "section"; inView?: boolean }) {
  const Comp = motion[as] as typeof motion.ul;
  const trigger = inView ? { whileInView: "show", viewport: { once: true, margin: "-40px" } } : { animate: "show" };
  return <Comp variants={listVariants} initial="hidden" {...trigger} {...rest} />;
}

export function StaggerItem({ as = "li", ...rest }: HTMLMotionProps<"li"> & { as?: "li" | "div" }) {
  const Comp = motion[as] as typeof motion.li;
  return <Comp variants={itemVariants} {...rest} />;
}

/** Centered dialog with a fading backdrop and a springy panel. */
export function Modal({
  open,
  onClose,
  children,
  className = "",
  z = "z-50",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  z?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`fixed inset-0 ${z} flex items-center justify-center bg-[#101828]/40 p-4 backdrop-blur-[2px]`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.div
            className={className}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Small popover/card entrance. */
export const popIn = {
  initial: { opacity: 0, scale: 0.96, y: -4 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: -2 },
  transition: { duration: 0.18, ease },
};

/** Slide-up sheet entrance (bottom cards). */
export const sheetIn = {
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 16 },
  transition: spring,
};

export { AnimatePresence, motion };

/** iOS-style switch with a springy knob (Jenni-like "Autocomplete" toggle). */
export function Switch({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={title}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs text-muted transition-colors hover:text-text"
    >
      {label}
      <span className={`flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors ${checked ? "justify-end bg-accent" : "justify-start bg-border-strong"}`}>
        <motion.span layout transition={spring} className="size-3.5 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}

/** Counts up to `value` (e.g. a similarity score). */
export function AnimatedNumber({ value, decimals = 1, suffix = "" }: { value: number; decimals?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fmt = (v: number) => `${v.toLocaleString("id-ID", { maximumFractionDigits: decimals })}${suffix}`;
    if (reduce) {
      el.textContent = fmt(value);
      return;
    }
    const controls = animate(0, value, { duration: 0.9, ease, onUpdate: (v) => (el.textContent = fmt(v)) });
    return () => controls.stop();
  }, [value, decimals, suffix, reduce]);
  return <span ref={ref} />;
}

/** Circular meter that sweeps to `value` percent. */
export function ScoreRing({ value, color, size = 64 }: { value: number; color: string; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={6} />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - Math.min(100, Math.max(0, value)) / 100) }}
        transition={{ duration: 0.9, ease }}
      />
    </svg>
  );
}
