import Mathlib.Tactic
import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.LocallyUniformLimit
import Mathlib.Analysis.Complex.AbsMax
import Mathlib.Analysis.Complex.OpenMapping
import Mathlib.Analysis.Complex.RemovableSingularity
import Mathlib.Analysis.Complex.RiemannMapping
import Mathlib.Analysis.Complex.UnitDisc.Basic
import Mathlib.Analysis.Complex.Liouville
import Mathlib.Topology.UniformSpace.Ascoli
import Mathlib.Topology.UniformSpace.LocallyUniformConvergence
import Mathlib.Topology.MetricSpace.Sequences
import Mathlib.Analysis.SpecificLimits.Basic

namespace P7
open Complex Metric Filter Topology Set

/-- pseudo-hyperbolic Möbius map -/
noncomputable def M (a z : ℂ) : ℂ := (z - a) / (1 - starRingEnd ℂ a * z)

lemma sq_id (a b : ℂ) : ‖1 - starRingEnd ℂ a * b‖ ^ 2 - ‖b - a‖ ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖b‖ ^ 2) := by
  simp only [Complex.sq_norm, Complex.normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re,
    Complex.one_im, Complex.mul_re, Complex.mul_im, Complex.conj_re, Complex.conj_im]
  ring

lemma one_sub_pos {a : ℂ} (ha : ‖a‖ < 1) : 0 < 1 - ‖a‖ ^ 2 := by
  nlinarith [norm_nonneg a]

lemma den_ne {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) : 1 - starRingEnd ℂ a * b ≠ 0 := by
  intro h
  have h1 : starRingEnd ℂ a * b = 1 := by linear_combination -h
  have h2 : ‖a‖ * ‖b‖ = 1 := by
    rw [← Complex.norm_conj a, ← norm_mul, h1, norm_one]
  nlinarith [norm_nonneg a, norm_nonneg b]

lemma M_lt {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) : ‖M a b‖ < 1 := by
  have h := norm_pos_iff.2 (den_ne ha hb)
  rw [M, norm_div, div_lt_one h]
  have h1 := sq_id a b
  have h2 := mul_pos (one_sub_pos ha) (one_sub_pos hb)
  exact lt_of_pow_lt_pow_left₀ 2 h.le (by linarith)

lemma M_inv {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) : M (-a) (M a b) = b := by
  have h := den_ne ha hb
  have h2 := den_ne ha ha
  have h3 : 1 - starRingEnd ℂ (-a) * M a b ≠ 0 := den_ne (by simpa using ha) (M_lt ha hb)
  have h4 : (1 - starRingEnd ℂ (-a) * M a b) * (1 - starRingEnd ℂ a * b) = 1 - starRingEnd ℂ a * a := by
    rw [M, map_neg]; field_simp; ring
  have h5 : (M a b - -a) * (1 - starRingEnd ℂ a * b) = b * (1 - starRingEnd ℂ a * a) := by
    rw [M, sub_neg_eq_add, add_mul, div_mul_cancel₀ _ h]; ring
  rw [M, div_eq_iff h3]
  apply mul_right_cancel₀ h
  rw [h5, mul_assoc, h4]

lemma M_diff {a : ℂ} (ha : ‖a‖ < 1) : DifferentiableOn ℂ (M a) (ball 0 1) := by
  intro z hz
  apply DifferentiableAt.differentiableWithinAt
  unfold M
  exact (differentiableAt_id.sub_const a).div
    ((differentiableAt_const _).sub (differentiableAt_id.const_mul _))
    (den_ne ha (by simpa using hz))

variable {f : ℂ → ℂ}

lemma SP (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) : ‖M (f a) (f b)‖ ≤ ‖M a b‖ := by
  have hfa : ‖f a‖ < 1 := by simpa using hm (show a ∈ ball (0:ℂ) 1 by simpa using ha)
  have hna : ‖-a‖ < 1 := by simpa using ha
  have m1 : MapsTo (M (-a)) (ball 0 1) (ball 0 1) := fun z hz => by
    simpa using M_lt hna (by simpa using hz : ‖z‖ < 1)
  have m2 : MapsTo (M (f a)) (ball 0 1) (ball 0 1) := fun z hz => by
    simpa using M_lt hfa (by simpa using hz : ‖z‖ < 1)
  have hd : DifferentiableOn ℂ (fun z => M (f a) (f (M (-a) z))) (ball 0 1) :=
    (M_diff hfa).comp (hf.comp (M_diff hna) m1) (hm.comp m1)
  have hmm : MapsTo (fun z => M (f a) (f (M (-a) z))) (ball 0 1) (ball 0 1) := m2.comp (hm.comp m1)
  have h0 : (fun z => M (f a) (f (M (-a) z))) 0 = 0 := by simp [M]
  have := Complex.norm_le_norm_of_mapsTo_ball hd (hmm.mono_right ball_subset_closedBall) h0 (M_lt ha hb)
  simpa only [M_inv ha hb] using this

lemma SP' (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) :
    (1 - ‖a‖ ^ 2) * (1 - ‖b‖ ^ 2) * ‖1 - starRingEnd ℂ (f a) * f b‖ ^ 2 ≤
      (1 - ‖f a‖ ^ 2) * (1 - ‖f b‖ ^ 2) * ‖1 - starRingEnd ℂ a * b‖ ^ 2 := by
  have hfa : ‖f a‖ < 1 := by simpa using hm (show a ∈ ball (0:ℂ) 1 by simpa using ha)
  have hfb : ‖f b‖ < 1 := by simpa using hm (show b ∈ ball (0:ℂ) 1 by simpa using hb)
  have h := SP hf hm ha hb
  have d1 := norm_pos_iff.2 (den_ne ha hb)
  have d2 := norm_pos_iff.2 (den_ne hfa hfb)
  rw [M, M, norm_div, norm_div, div_le_div_iff₀ d2 d1] at h
  have h2 := pow_le_pow_left₀ (by positivity) h 2
  rw [mul_pow, mul_pow] at h2
  rw [← sq_id, ← sq_id]
  nlinarith

lemma strict {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) (hab : a ≠ b) {r : ℝ} (hr0 : 0 < r) (hr : r < 1) :
    ‖M (r * a) (r * b)‖ < ‖M a b‖ := by
  have hra : ‖(r:ℂ) * a‖ < 1 := by
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]; nlinarith [norm_nonneg a]
  have hrb : ‖(r:ℂ) * b‖ < 1 := by
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]; nlinarith [norm_nonneg b]
  have d1 := norm_pos_iff.2 (den_ne ha hb)
  have d2 := norm_pos_iff.2 (den_ne hra hrb)
  have hba : 0 < ‖b - a‖ := norm_pos_iff.2 (sub_ne_zero.2 hab.symm)
  rw [M, M, norm_div, norm_div, div_lt_div_iff₀ d2 d1, ← mul_sub, norm_mul, Complex.norm_real,
    Real.norm_of_nonneg hr0.le]
  have key : r * ‖1 - starRingEnd ℂ a * b‖ < ‖1 - starRingEnd ℂ ((r:ℂ) * a) * ((r:ℂ) * b)‖ := by
    apply lt_of_pow_lt_pow_left₀ 2 d2.le
    have e : ‖1 - starRingEnd ℂ ((r:ℂ) * a) * ((r:ℂ) * b)‖ ^ 2 - (r * ‖1 - starRingEnd ℂ a * b‖) ^ 2 =
        (1 - r ^ 2) * (1 - r ^ 2 * (‖a‖ ^ 2 * ‖b‖ ^ 2)) := by
      rw [mul_pow]
      simp only [Complex.sq_norm, Complex.normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re,
        Complex.one_im, Complex.mul_re, Complex.mul_im, Complex.conj_re, Complex.conj_im, map_mul,
        Complex.ofReal_re, Complex.ofReal_im]
      ring
    have h1 : 0 < 1 - r ^ 2 := by nlinarith
    have h2 : ‖a‖ ^ 2 * ‖b‖ ^ 2 < 1 := by
      have := one_sub_pos ha
      have := one_sub_pos hb
      nlinarith [sq_nonneg ‖a‖, sq_nonneg ‖b‖]
    have h3 : 0 < 1 - r ^ 2 * (‖a‖ ^ 2 * ‖b‖ ^ 2) := by
      have : 0 ≤ ‖a‖ ^ 2 * ‖b‖ ^ 2 := by positivity
      nlinarith [sq_nonneg r]
    have := mul_pos h1 h3
    linarith
  nlinarith

lemma fixed (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    {r : ℝ} (hr0 : 0 < r) (hr : r < 1) : ∃ z, ‖z‖ < 1 ∧ (r:ℂ) * f z = z := by
  have hsub : closedBall (0:ℂ) r ⊆ ball 0 1 := closedBall_subset_ball hr
  have hgm : ∀ z, ‖z‖ < 1 → (r:ℂ) * f z ∈ closedBall (0:ℂ) r := by
    intro z hz
    have : ‖f z‖ < 1 := by simpa using hm (show z ∈ ball (0:ℂ) 1 by simpa using hz)
    rw [mem_closedBall_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith
  have hlt : ∀ z ∈ closedBall (0:ℂ) r, ‖z‖ < 1 := fun z hz => by simpa using hsub hz
  have hgc : ContinuousOn (fun z => (r:ℂ) * f z) (closedBall 0 r) :=
    continuousOn_const.mul (hf.continuousOn.mono hsub)
  have hc : ContinuousOn (fun z => ‖M z ((r:ℂ) * f z)‖) (closedBall 0 r) := by
    unfold M
    apply ContinuousOn.norm
    apply ContinuousOn.div (hgc.sub continuousOn_id)
    · exact continuousOn_const.sub ((Complex.continuous_conj.comp_continuousOn continuousOn_id).mul hgc)
    · intro z hz
      exact den_ne (hlt z hz) (hlt _ (hgm z (hlt z hz)))
  obtain ⟨z, hz, hmin⟩ := (isCompact_closedBall (0:ℂ) r).exists_isMinOn ⟨0, by simp [hr0.le]⟩ hc
  refine ⟨z, hlt z hz, ?_⟩
  by_contra hne
  have hz1 := hlt z hz
  have hw := hgm z hz1
  have hw1 := hlt _ hw
  have h1 : ‖M z ((r:ℂ) * f z)‖ ≤ ‖M ((r:ℂ) * f z) ((r:ℂ) * f ((r:ℂ) * f z))‖ := hmin hw
  have h2 := SP hf hm hz1 hw1
  by_cases he : f z = f ((r:ℂ) * f z)
  · rw [← he] at h1
    have : M ((r:ℂ) * f z) ((r:ℂ) * f z) = 0 := by simp [M]
    rw [this, norm_zero] at h1
    have h3 := norm_le_zero_iff.1 h1
    rw [M, div_eq_zero_iff, or_iff_left (den_ne hz1 hw1), sub_eq_zero] at h3
    exact hne h3
  · have h3 := strict (by simpa using hm (show z ∈ ball (0:ℂ) 1 by simpa using hz1))
      (by simpa using hm (show (r:ℂ) * f z ∈ ball (0:ℂ) 1 by simpa using hw1)) he hr0 hr
    linarith

/-- Wolff's lemma -/
lemma wolff (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z, ‖z‖ < 1 →
      (1 - ‖z‖ ^ 2) * ‖w - f z‖ ^ 2 ≤ (1 - ‖f z‖ ^ 2) * ‖w - z‖ ^ 2 := by
  let r : ℕ → ℝ := fun k => 1 - 1 / ((k:ℝ) + 2)
  have hr : ∀ k, 0 < r k ∧ r k < 1 := by
    intro k
    have h : (0:ℝ) < (k:ℝ) + 2 := by positivity
    have h1 : 1 / ((k:ℝ) + 2) < 1 := by rw [div_lt_one h]; linarith [(Nat.cast_nonneg k : (0:ℝ) ≤ k)]
    have h2 : 0 < 1 / ((k:ℝ) + 2) := by positivity
    constructor <;> simp only [r] <;> linarith
  have hrt : Tendsto r atTop (𝓝 1) := by
    have h1 : Tendsto (fun k : ℕ => ((k:ℝ) + 2)) atTop atTop :=
      tendsto_atTop_add_const_right _ _ tendsto_natCast_atTop_atTop
    have h2 := (tendsto_const_nhds (x := (1:ℝ))).sub (h1.const_div_atTop 1)
    simpa [r] using h2
  choose z hz hzf using fun k => fixed hf hm (hr k).1 (hr k).2
  obtain ⟨w, hw, φ, hφ, hlim⟩ := (isCompact_closedBall (0:ℂ) 1).tendsto_subseq
    (x := z) (fun k => by simpa using (hz k).le)
  have hrφ : Tendsto (fun k => ((r (φ k) : ℝ) : ℂ)) atTop (𝓝 1) := by
    have := (Complex.continuous_ofReal.tendsto 1).comp (hrt.comp hφ.tendsto_atTop)
    simpa [Function.comp_def] using this
  have hw1 : ‖w‖ = 1 := by
    by_contra hne
    have hlt : ‖w‖ < 1 := lt_of_le_of_ne (by simpa using hw) hne
    have hwb : w ∈ ball (0:ℂ) 1 := by simpa using hlt
    have hc : ContinuousAt f w := (hf.differentiableAt (isOpen_ball.mem_nhds hwb)).continuousAt
    have h1 : Tendsto (fun k => ((r (φ k) : ℝ) : ℂ) * f (z (φ k))) atTop (𝓝 (1 * f w)) :=
      hrφ.mul (hc.tendsto.comp hlim)
    have h2 : (fun k => ((r (φ k) : ℝ) : ℂ) * f (z (φ k))) = z ∘ φ := by
      ext k; exact hzf (φ k)
    rw [h2, one_mul] at h1
    exact hfix w hwb (tendsto_nhds_unique h1 hlim)
  refine ⟨w, hw1, fun x hx => ?_⟩
  have hnw : ∀ y, ‖1 - starRingEnd ℂ w * y‖ = ‖w - y‖ := by
    intro y
    have : 1 - starRingEnd ℂ w * y = starRingEnd ℂ w * (w - y) := by
      rw [mul_sub, Complex.conj_mul', hw1]; norm_num
    rw [this, norm_mul, Complex.norm_conj, hw1, one_mul]
  have hk : ∀ k, (1 - ‖x‖ ^ 2) * ‖1 - starRingEnd ℂ (z (φ k)) * ((r (φ k) : ℂ) * f x)‖ ^ 2 ≤
      (1 - ‖(r (φ k) : ℂ) * f x‖ ^ 2) * ‖1 - starRingEnd ℂ (z (φ k)) * x‖ ^ 2 := by
    intro k
    have hd : DifferentiableOn ℂ (fun y => (r (φ k) : ℂ) * f y) (ball 0 1) := hf.const_mul _
    have hmm : MapsTo (fun y => (r (φ k) : ℂ) * f y) (ball 0 1) (ball 0 1) := by
      intro y hy
      have h1 : ‖f y‖ < 1 := by simpa using hm hy
      rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (hr _).1.le]
      nlinarith [(hr (φ k)).1, (hr (φ k)).2, norm_nonneg (f y)]
    have h := SP' hd hmm (hz (φ k)) hx
    simp only [hzf] at h
    have hp := one_sub_pos (hz (φ k))
    rw [mul_assoc, mul_assoc] at h
    exact le_of_mul_le_mul_left h hp
  have hcz : Tendsto (fun k => starRingEnd ℂ (z (φ k))) atTop (𝓝 (starRingEnd ℂ w)) :=
    (Complex.continuous_conj.tendsto w).comp hlim
  have hrf : Tendsto (fun k => (r (φ k) : ℂ) * f x) atTop (𝓝 (f x)) := by
    simpa using hrφ.mul_const (f x)
  have l1 : Tendsto (fun k => (1 - ‖x‖ ^ 2) * ‖1 - starRingEnd ℂ (z (φ k)) * ((r (φ k) : ℂ) * f x)‖ ^ 2) atTop
      (𝓝 ((1 - ‖x‖ ^ 2) * ‖1 - starRingEnd ℂ w * f x‖ ^ 2)) :=
    ((tendsto_const_nhds.sub (hcz.mul hrf)).norm.pow 2).const_mul _
  have l2 : Tendsto (fun k => (1 - ‖(r (φ k) : ℂ) * f x‖ ^ 2) * ‖1 - starRingEnd ℂ (z (φ k)) * x‖ ^ 2) atTop
      (𝓝 ((1 - ‖f x‖ ^ 2) * ‖1 - starRingEnd ℂ w * x‖ ^ 2)) :=
    (tendsto_const_nhds.sub (hrf.norm.pow 2)).mul ((tendsto_const_nhds.sub (hcz.mul_const x)).norm.pow 2)
  have := le_of_tendsto_of_tendsto' l1 l2 hk
  rwa [hnw, hnw] at this

/-- Cayley transform sending `w` to infinity -/
noncomputable def C (w z : ℂ) : ℂ := I * (w + z) / (w - z)

lemma sub_ne {w z : ℂ} (hw : ‖w‖ = 1) (hz : ‖z‖ < 1) : w - z ≠ 0 := by
  intro h; rw [sub_eq_zero] at h; rw [h] at hw; linarith

lemma C_im {w z : ℂ} (hw : ‖w‖ = 1) : (C w z).im = (1 - ‖z‖ ^ 2) / ‖w - z‖ ^ 2 := by
  have h1 : (1:ℝ) = ‖w‖ ^ 2 := by rw [hw]; norm_num
  rw [h1, C, Complex.div_im]
  simp only [Complex.sq_norm]
  rw [← sub_div]
  congr 1
  simp only [Complex.normSq_apply, Complex.sub_re, Complex.sub_im, Complex.add_re, Complex.add_im,
    Complex.mul_re, Complex.mul_im, Complex.I_re, Complex.I_im]
  ring

lemma C_inj {w a b : ℂ} (hw : ‖w‖ = 1) (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) (h : C w a = C w b) : a = b := by
  have h1 := sub_ne hw ha
  have h2 := sub_ne hw hb
  have hw0 : w ≠ 0 := by rintro rfl; simp at hw
  rw [C, C, div_eq_div_iff h1 h2] at h
  have h3 : (2 * I * w) * (a - b) = 0 := by linear_combination h
  have h4 : (2 * I * w) ≠ 0 := by simp [hw0]
  exact sub_eq_zero.1 ((mul_eq_zero.1 h3).resolve_left h4)

lemma C_diff {w z : ℂ} (hw : ‖w‖ = 1) (hz : ‖z‖ < 1) : DifferentiableAt ℂ (C w) z := by
  unfold C
  exact (((differentiableAt_const w).add differentiableAt_id).const_mul I).div
    ((differentiableAt_const w).sub differentiableAt_id) (sub_ne hw hz)

lemma iter_maps (hm : MapsTo f (ball 0 1) (ball 0 1)) (n : ℕ) {z : ℂ} (hz : ‖z‖ < 1) :
    ‖f^[n] z‖ < 1 := by
  simpa using hm.iterate n (show z ∈ ball (0:ℂ) 1 by simpa using hz)

lemma iter_diff (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1)) (n : ℕ) :
    DifferentiableOn ℂ f^[n] (ball 0 1) := by
  induction n with
  | zero => exact differentiableOn_id
  | succ n ih => rw [Function.iterate_succ']; exact hf.comp ih (hm.iterate n)

/-- orbits leave every compact set -/
lemma escape (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) {w : ℂ} (hw : ‖w‖ = 1)
    (hW : ∀ z, ‖z‖ < 1 → (1 - ‖z‖ ^ 2) * ‖w - f z‖ ^ 2 ≤ (1 - ‖f z‖ ^ 2) * ‖w - z‖ ^ 2)
    {z0 : ℂ} (hz0 : ‖z0‖ < 1) {ρ : ℝ} (hρ : ρ < 1) : ∀ᶠ n in atTop, ρ < ‖f^[n] z0‖ := by
  by_contra hcon
  rw [Filter.not_eventually] at hcon
  have hfr : ∃ᶠ n in atTop, f^[n] z0 ∈ closedBall (0:ℂ) ρ :=
    hcon.mono fun n hn => by simpa using hn
  obtain ⟨p, hp, φ, hφ, hlim⟩ := (isCompact_closedBall (0:ℂ) ρ).tendsto_subseq' hfr
  have hp1 : ‖p‖ < 1 := lt_of_le_of_lt (by simpa using hp) hρ
  have hpb : p ∈ ball (0:ℂ) 1 := by simpa using hp1
  have hfp1 : ‖f p‖ < 1 := by simpa using hm hpb
  have hmono1 : ∀ z, ‖z‖ < 1 → (C w z).im ≤ (C w (f z)).im := by
    intro z hz
    have hfz : ‖f z‖ < 1 := by simpa using hm (show z ∈ ball (0:ℂ) 1 by simpa using hz)
    have d1 := norm_pos_iff.2 (sub_ne hw hz)
    have d2 := norm_pos_iff.2 (sub_ne hw hfz)
    rw [C_im hw, C_im hw, div_le_div_iff₀ (by positivity) (by positivity)]
    exact hW z hz
  have hmono : Monotone (fun n => (C w (f^[n] z0)).im) := by
    apply monotone_nat_of_le_succ
    intro n
    rw [Function.iterate_succ_apply']
    exact hmono1 _ (iter_maps hm n hz0)
  have hfc : ContinuousAt f p := (hf.differentiableAt (isOpen_ball.mem_nhds hpb)).continuousAt
  have t1 : Tendsto (fun k => C w (f^[φ k] z0)) atTop (𝓝 (C w p)) :=
    (C_diff hw hp1).continuousAt.tendsto.comp hlim
  have t2 : Tendsto (fun k => C w (f^[φ k + 1] z0)) atTop (𝓝 (C w (f p))) := by
    have := (C_diff hw hfp1).continuousAt.tendsto.comp (hfc.tendsto.comp hlim)
    refine this.congr fun k => ?_
    simp only [Function.comp, Function.iterate_succ_apply']
  have t3 : Tendsto (fun k => C w (f^[φ (k + 1)] z0)) atTop (𝓝 (C w p)) :=
    t1.comp (tendsto_add_atTop_nat 1)
  have hle : (C w (f p)).im ≤ (C w p).im :=
    le_of_tendsto_of_tendsto' ((Complex.continuous_im.tendsto _).comp t2)
      ((Complex.continuous_im.tendsto _).comp t3)
      (fun k => hmono (Nat.succ_le_of_lt (hφ (Nat.lt_succ_self k))))
  have heq : (C w (f p) - C w p).im = 0 := by
    rw [Complex.sub_im]; linarith [hmono1 p hp1]
  -- the difference is constant
  let G : ℂ → ℂ := fun z => C w (f z) - C w z
  have hGd : DifferentiableOn ℂ G (ball 0 1) := by
    intro z hz
    have hz1 : ‖z‖ < 1 := by simpa using hz
    have hfz : ‖f z‖ < 1 := by simpa using hm hz
    exact (((C_diff hw hfz).comp z (hf.differentiableAt (isOpen_ball.mem_nhds hz))).sub
      (C_diff hw hz1)).differentiableWithinAt
  have hGa : AnalyticOnNhd ℂ G (ball 0 1) := hGd.analyticOnNhd isOpen_ball
  have hconst : ∀ z ∈ ball (0:ℂ) 1, G z = G p := by
    rcases hGa.is_constant_or_isOpen (convex_ball (0:ℂ) 1).isPreconnected with ⟨c, hc⟩ | hopen
    · intro z hz; rw [hc z hz, hc p hpb]
    · exfalso
      have ho := hopen (ball 0 1) subset_rfl isOpen_ball
      have hmem : G p ∈ G '' ball 0 1 := ⟨p, hpb, rfl⟩
      obtain ⟨ε, hε, hsub⟩ := Metric.isOpen_iff.1 ho _ hmem
      obtain ⟨z, hz, hz'⟩ := hsub (show G p - (ε / 2 : ℝ) * I ∈ ball (G p) ε by
        rw [mem_ball, dist_eq_norm, sub_sub_cancel_left, norm_neg, norm_mul, Complex.norm_I, mul_one,
          Complex.norm_real, Real.norm_of_nonneg (by positivity)]
        linarith)
      have h1 : 0 ≤ (G z).im := by
        have := hmono1 z (by simpa using hz)
        simp only [G, Complex.sub_im]; linarith
      rw [hz'] at h1
      have h2 : (G p).im = 0 := heq
      simp [h2] at h1
      linarith
  have hiter : ∀ n, C w (f^[n] z0) = C w z0 + n * G p := by
    intro n
    induction n with
    | zero => simp
    | succ n ih =>
      have h1 := hconst (f^[n] z0) (by simpa using iter_maps hm n hz0)
      rw [Function.iterate_succ_apply']
      have h2 : C w (f (f^[n] z0)) = G (f^[n] z0) + C w (f^[n] z0) := by simp [G]
      rw [h2, h1, ih]; push_cast; ring
  have t4 : Tendsto (fun k => ‖C w (f^[φ (k + 1)] z0) - C w (f^[φ k] z0)‖) atTop (𝓝 0) := by
    simpa using (t3.sub t1).norm
  have hb : ‖G p‖ ≤ 0 := by
    refine ge_of_tendsto' t4 fun k => ?_
    have h1 : φ k + 1 ≤ φ (k + 1) := hφ (Nat.lt_succ_self k)
    have h2 : ((φ k : ℝ) + 1) ≤ φ (k + 1) := by exact_mod_cast h1
    have e : C w (f^[φ (k + 1)] z0) - C w (f^[φ k] z0) =
        (((φ (k + 1) : ℝ) - (φ k : ℝ) : ℝ) : ℂ) * G p := by
      rw [hiter, hiter]; push_cast; ring
    rw [e, norm_mul, Complex.norm_real, Real.norm_of_nonneg (by linarith)]
    nlinarith [norm_nonneg (G p)]
  have hG0 : G p = 0 := norm_le_zero_iff.1 hb
  exact hfix p hpb (C_inj hw hfp1 hp1 (sub_eq_zero.1 hG0))

lemma wolff_iter (hm : MapsTo f (ball 0 1) (ball 0 1)) {w : ℂ} (hw : ‖w‖ = 1)
    (hW : ∀ z, ‖z‖ < 1 → (1 - ‖z‖ ^ 2) * ‖w - f z‖ ^ 2 ≤ (1 - ‖f z‖ ^ 2) * ‖w - z‖ ^ 2)
    (n : ℕ) {z : ℂ} (hz : ‖z‖ < 1) :
    (1 - ‖z‖ ^ 2) * ‖w - f^[n] z‖ ^ 2 ≤ (1 - ‖f^[n] z‖ ^ 2) * ‖w - z‖ ^ 2 := by
  induction n with
  | zero => simp
  | succ n ih =>
    have h1 := iter_maps hm n hz
    have h2 := hW _ h1
    rw [Function.iterate_succ_apply']
    have p1 := one_sub_pos h1
    have p0 := one_sub_pos hz
    have h3 : (1 - ‖f^[n] z‖ ^ 2) * ((1 - ‖z‖ ^ 2) * ‖w - f (f^[n] z)‖ ^ 2) ≤
        (1 - ‖f^[n] z‖ ^ 2) * ((1 - ‖f (f^[n] z)‖ ^ 2) * ‖w - z‖ ^ 2) := by
      have p2 : 0 ≤ 1 - ‖f (f^[n] z)‖ ^ 2 := by
        have := iter_maps hm (n+1) hz
        rw [Function.iterate_succ_apply'] at this
        exact (one_sub_pos this).le
      calc _ = (1 - ‖z‖ ^ 2) * ((1 - ‖f^[n] z‖ ^ 2) * ‖w - f (f^[n] z)‖ ^ 2) := by ring
        _ ≤ (1 - ‖z‖ ^ 2) * ((1 - ‖f (f^[n] z)‖ ^ 2) * ‖w - f^[n] z‖ ^ 2) :=
            mul_le_mul_of_nonneg_left h2 p0.le
        _ = (1 - ‖f (f^[n] z)‖ ^ 2) * ((1 - ‖z‖ ^ 2) * ‖w - f^[n] z‖ ^ 2) := by ring
        _ ≤ (1 - ‖f (f^[n] z)‖ ^ 2) * ((1 - ‖f^[n] z‖ ^ 2) * ‖w - z‖ ^ 2) :=
            mul_le_mul_of_nonneg_left ih p2
        _ = _ := by ring
    exact le_of_mul_le_mul_left h3 p1

/-- quantitative estimate -/
lemma estimate (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    {w : ℂ} (hw : ‖w‖ = 1)
    (hW : ∀ z, ‖z‖ < 1 → (1 - ‖z‖ ^ 2) * ‖w - f z‖ ^ 2 ≤ (1 - ‖f z‖ ^ 2) * ‖w - z‖ ^ 2)
    {R : ℝ} (hR1 : R < 1) (n : ℕ) {y : ℂ} (hy : ‖y‖ ≤ R) :
    (1 - R ^ 2) ^ 2 * ‖w - f^[n] y‖ ^ 2 ≤ 16 * (1 - ‖f^[n] 0‖ ^ 2) := by
  have hy1 : ‖y‖ < 1 := hy.trans_lt hR1
  have hR0 : 0 ≤ R := (norm_nonneg y).trans hy
  have a1 := iter_maps hm n hy1
  have b1 := iter_maps hm n (show ‖(0:ℂ)‖ < 1 by simp)
  have h := SP' (iter_diff hf hm n) (hm.iterate n) hy1 (show ‖(0:ℂ)‖ < 1 by simp)
  have hW' := wolff_iter hm hw hW n hy1
  set A := f^[n] y
  set B := f^[n] 0
  simp only [norm_zero, mul_zero, sub_zero, norm_one] at h
  have pA := one_sub_pos a1
  have pB := one_sub_pos b1
  have q : 1 - R ^ 2 ≤ 1 - ‖y‖ ^ 2 := by nlinarith [norm_nonneg y]
  have qR : 0 < 1 - R ^ 2 := by nlinarith
  have h1 : (1 - ‖A‖ ^ 2) / 2 ≤ ‖1 - starRingEnd ℂ A * B‖ := by
    have h2 : 1 - ‖A‖ * ‖B‖ ≤ ‖1 - starRingEnd ℂ A * B‖ := by
      have := norm_sub_norm_le (1:ℂ) (starRingEnd ℂ A * B)
      rwa [norm_one, norm_mul, Complex.norm_conj] at this
    nlinarith [norm_nonneg A, norm_nonneg B]
  have h2 : ((1 - ‖A‖ ^ 2) / 2) ^ 2 ≤ ‖1 - starRingEnd ℂ A * B‖ ^ 2 := pow_le_pow_left₀ (by linarith) h1 2
  have h3 : (1 - ‖A‖ ^ 2) * ((1 - R ^ 2) * (1 - ‖A‖ ^ 2)) ≤ (1 - ‖A‖ ^ 2) * (4 * (1 - ‖B‖ ^ 2)) := by
    have h4 : (1 - R ^ 2) * ((1 - ‖A‖ ^ 2) / 2) ^ 2 ≤ (1 - ‖y‖ ^ 2) * ‖1 - starRingEnd ℂ A * B‖ ^ 2 :=
      mul_le_mul q h2 (by positivity) (by linarith)
    nlinarith
  have h5 := le_of_mul_le_mul_left h3 pA
  have h6 : ‖w - y‖ ^ 2 ≤ 4 := by
    have := norm_sub_le w y
    nlinarith [norm_nonneg (w - y), norm_nonneg y]
  have h7 : (1 - R ^ 2) * ‖w - A‖ ^ 2 ≤ 4 * (1 - ‖A‖ ^ 2) := by
    have h8 : (1 - R ^ 2) * ‖w - A‖ ^ 2 ≤ (1 - ‖y‖ ^ 2) * ‖w - A‖ ^ 2 :=
      mul_le_mul_of_nonneg_right q (by positivity)
    nlinarith
  nlinarith

end P7

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  obtain ⟨w, hw, hW⟩ := P7.wolff hf hm hfix
  refine ⟨w, hw, ?_⟩
  rw [Metric.tendstoLocallyUniformlyOn_iff]
  intro ε hε x hx
  have hx1 : ‖x‖ < 1 := by simpa using hx
  obtain ⟨R, hR0, hR1⟩ := exists_between hx1
  have hRn : 0 ≤ R := (norm_nonneg x).trans hR0.le
  refine ⟨Metric.ball 0 R, mem_nhdsWithin_of_mem_nhds (Metric.isOpen_ball.mem_nhds (by simpa using hR0)), ?_⟩
  have qR : 0 < 1 - R ^ 2 := by nlinarith
  set δ : ℝ := (1 - R ^ 2) ^ 2 * ε ^ 2 / 32 with hδ
  have hδ0 : 0 < δ := by positivity
  have hev := P7.escape hf hm hfix hw hW (z0 := 0) (by simp) (ρ := 1 - δ) (by linarith)
  filter_upwards [hev] with n hn y hy
  have h1 := P7.estimate hf hm hw hW hR1 n (show ‖y‖ ≤ R by simpa using (Metric.mem_ball.1 hy).le)
  have hb := P7.iter_maps hm n (show ‖(0:ℂ)‖ < 1 by simp)
  have h2 : 1 - ‖f^[n] 0‖ ^ 2 < 2 * δ := by nlinarith [norm_nonneg (f^[n] 0)]
  rw [dist_eq_norm]
  have h3 : (1 - R ^ 2) ^ 2 * ‖w - f^[n] y‖ ^ 2 < (1 - R ^ 2) ^ 2 * ε ^ 2 := by
    rw [hδ] at h2; linarith
  exact lt_of_pow_lt_pow_left₀ 2 hε.le (lt_of_mul_lt_mul_left h3 (by positivity))

#print axioms problem7
