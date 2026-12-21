import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.LocallyUniformLimit
import Mathlib.Analysis.Complex.OpenMapping
import Mathlib.Analysis.SpecificLimits.Basic

open Set Metric Filter Complex Topology

namespace Problem7Aux

/-- Involutive Möbius automorphism of the unit disk swapping `0` and `a`. -/
noncomputable def mobius (a z : ℂ) : ℂ :=
  (a - z) / (1 - starRingEnd ℂ a * z)

lemma one_sub_conj_mul_ne_zero {a z : ℂ} (ha : a ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    1 - starRingEnd ℂ a * z ≠ 0 := by
  rw [mem_ball_zero_iff] at ha hz
  intro h
  have h1 : starRingEnd ℂ a * z = 1 := (sub_eq_zero.mp h).symm
  have h2 : ‖starRingEnd ℂ a * z‖ = 1 := by rw [h1, norm_one]
  rw [norm_mul, RingHomIsometric.norm_map] at h2
  have h3 : ‖a‖ * ‖z‖ < 1 := by
    calc ‖a‖ * ‖z‖ ≤ ‖a‖ * 1 := mul_le_mul_of_nonneg_left hz.le (norm_nonneg a)
      _ = ‖a‖ := mul_one _
      _ < 1 := ha
  linarith

lemma norm_sq_one_sub_conj_mul_sub (a z : ℂ) :
    ‖1 - starRingEnd ℂ a * z‖ ^ 2 - ‖a - z‖ ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) := by
  simp only [Complex.sq_norm, Complex.normSq_apply, sub_re, sub_im, one_re, one_im,
    mul_re, mul_im, conj_re, conj_im]
  ring

lemma one_sub_norm_sq_mobius {a z : ℂ} (ha : a ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    1 - ‖mobius a z‖ ^ 2 =
      (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) / ‖1 - starRingEnd ℂ a * z‖ ^ 2 := by
  have hne : ‖1 - starRingEnd ℂ a * z‖ ≠ 0 :=
    norm_ne_zero_iff.mpr (one_sub_conj_mul_ne_zero ha hz)
  have hne2 : ‖1 - starRingEnd ℂ a * z‖ ^ 2 ≠ 0 := pow_ne_zero 2 hne
  rw [mobius, norm_div, div_pow, one_sub_div hne2, norm_sq_one_sub_conj_mul_sub]

lemma mobius_mapsTo {a : ℂ} (ha : a ∈ ball (0 : ℂ) 1) :
    MapsTo (mobius a) (ball 0 1) (ball 0 1) := by
  intro z hz
  rw [mem_ball_zero_iff] at ha hz ⊢
  have h1 : 0 < 1 - ‖a‖ ^ 2 := by nlinarith [norm_nonneg a]
  have h2 : 0 < 1 - ‖z‖ ^ 2 := by nlinarith [norm_nonneg z]
  have h3 : 0 < ‖1 - starRingEnd ℂ a * z‖ ^ 2 :=
    sq_pos_of_pos (norm_pos_iff.mpr (one_sub_conj_mul_ne_zero (mem_ball_zero_iff.mpr ha)
      (mem_ball_zero_iff.mpr hz)))
  have h4 : 0 < 1 - ‖mobius a z‖ ^ 2 := by
    rw [one_sub_norm_sq_mobius (mem_ball_zero_iff.mpr ha) (mem_ball_zero_iff.mpr hz)]
    positivity
  nlinarith [norm_nonneg (mobius a z)]

lemma mobius_zero (a : ℂ) : mobius a 0 = a := by
  simp [mobius]

lemma mobius_self (a : ℂ) : mobius a a = 0 := by
  simp [mobius]

lemma mobius_invol {a z : ℂ} (ha : a ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    mobius a (mobius a z) = z := by
  have hne1 : 1 - starRingEnd ℂ a * z ≠ 0 := one_sub_conj_mul_ne_zero ha hz
  have hne2 : 1 - starRingEnd ℂ a * mobius a z ≠ 0 :=
    one_sub_conj_mul_ne_zero ha (mobius_mapsTo ha hz)
  dsimp only [mobius] at hne2 ⊢
  rw [div_eq_iff hne2]
  apply mul_right_cancel₀ hne1
  have hdiv : (a - z) / (1 - starRingEnd ℂ a * z) * (1 - starRingEnd ℂ a * z) = a - z :=
    div_mul_cancel₀ _ hne1
  calc (a - (a - z) / (1 - starRingEnd ℂ a * z)) * (1 - starRingEnd ℂ a * z)
      = a * (1 - starRingEnd ℂ a * z) -
          (a - z) / (1 - starRingEnd ℂ a * z) * (1 - starRingEnd ℂ a * z) := by ring
    _ = a * (1 - starRingEnd ℂ a * z) - (a - z) := by rw [hdiv]
    _ = z * (1 - starRingEnd ℂ a * z) - z * starRingEnd ℂ a * (a - z) := by ring
    _ = z * (1 - starRingEnd ℂ a * z) -
          z * starRingEnd ℂ a * ((a - z) / (1 - starRingEnd ℂ a * z) * (1 - starRingEnd ℂ a * z)) := by
          rw [hdiv]
    _ = z * (1 - starRingEnd ℂ a * ((a - z) / (1 - starRingEnd ℂ a * z))) *
          (1 - starRingEnd ℂ a * z) := by ring

lemma differentiableOn_mobius {a : ℂ} (ha : a ∈ ball (0 : ℂ) 1) :
    DifferentiableOn ℂ (mobius a) (ball 0 1) := by
  refine DifferentiableOn.div (differentiableOn_const a |>.sub differentiableOn_id)
    (differentiableOn_const 1 |>.sub ((differentiableOn_const (starRingEnd ℂ a)).mul differentiableOn_id)) ?_
  intro z hz
  exact one_sub_conj_mul_ne_zero ha hz

/-- Schwarz–Pick inequality in pseudo-hyperbolic form. -/
lemma schwarz_pick {g : ℂ → ℂ} (hg : DifferentiableOn ℂ g (ball 0 1))
    (hm : MapsTo g (ball 0 1) (ball 0 1)) {u z : ℂ}
    (hu : u ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    ‖mobius (g u) (g z)‖ ≤ ‖mobius u z‖ := by
  set h : ℂ → ℂ := mobius (g u) ∘ g ∘ mobius u
  have hh_diff : DifferentiableOn ℂ h (ball 0 1) := by
    refine (differentiableOn_mobius (hm hu)).comp ?_ ?_
    · exact hg.comp (differentiableOn_mobius hu) (mobius_mapsTo hu)
    · intro x hx
      exact hm (mobius_mapsTo hu hx)
  have hh_maps : MapsTo h (ball 0 1) (closedBall 0 1) := fun x hx =>
    ball_subset_closedBall (mobius_mapsTo (hm hu) (hm (mobius_mapsTo hu hx)))
  have hh0 : h 0 = 0 := by
    simp [h, mobius_zero, mobius_self]
  have hv : mobius u z ∈ ball (0 : ℂ) 1 := mobius_mapsTo hu hz
  have hsch := Complex.norm_le_norm_of_mapsTo_ball hh_diff hh_maps hh0 (mem_ball_zero_iff.mp hv)
  simpa [h, mobius_invol hu hz] using hsch

/-- Schwarz–Pick inequality in horodisk/Poisson kernel form. -/
lemma schwarz_pick_inv {g : ℂ → ℂ} (hg : DifferentiableOn ℂ g (ball 0 1))
    (hm : MapsTo g (ball 0 1) (ball 0 1)) {u z : ℂ}
    (hu : u ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    ‖1 - starRingEnd ℂ (g u) * g z‖ ^ 2 / ((1 - ‖g u‖ ^ 2) * (1 - ‖g z‖ ^ 2)) ≤
      ‖1 - starRingEnd ℂ u * z‖ ^ 2 / ((1 - ‖u‖ ^ 2) * (1 - ‖z‖ ^ 2)) := by
  have hsp := schwarz_pick hg hm hu hz
  have hsq : ‖mobius (g u) (g z)‖ ^ 2 ≤ ‖mobius u z‖ ^ 2 :=
    pow_le_pow_left₀ (norm_nonneg _) hsp 2
  have h1 : 1 - ‖mobius u z‖ ^ 2 ≤ 1 - ‖mobius (g u) (g z)‖ ^ 2 := by linarith
  rw [one_sub_norm_sq_mobius hu hz, one_sub_norm_sq_mobius (hm hu) (hm hz)] at h1
  have hu' : ‖u‖ < 1 := mem_ball_zero_iff.mp hu
  have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
  have hpos : 0 < (1 - ‖u‖ ^ 2) * (1 - ‖z‖ ^ 2) / ‖1 - starRingEnd ℂ u * z‖ ^ 2 := by
    have hA : 0 < 1 - ‖u‖ ^ 2 := by nlinarith [norm_nonneg u]
    have hB : 0 < 1 - ‖z‖ ^ 2 := by nlinarith [norm_nonneg z]
    have hC : 0 < ‖1 - starRingEnd ℂ u * z‖ ^ 2 :=
      sq_pos_of_pos (norm_pos_iff.mpr (one_sub_conj_mul_ne_zero hu hz))
    positivity
  have hinv := inv_anti₀ hpos h1
  simpa [inv_div] using hinv

/-- Uniform local Lipschitz bound for holomorphic self-maps of the unit disk. -/
lemma schwarz_pick_lipschitz {g : ℂ → ℂ} (hg : DifferentiableOn ℂ g (ball 0 1))
    (hm : MapsTo g (ball 0 1) (ball 0 1)) {R : ℝ} (hR1 : R < 1)
    {u z : ℂ} (hu : u ∈ closedBall (0 : ℂ) R) (hz : z ∈ closedBall (0 : ℂ) R) :
    ‖g z - g u‖ ≤ (2 / (1 - R ^ 2)) * ‖z - u‖ := by
  rw [mem_closedBall_zero_iff] at hu hz
  have hR0 : 0 ≤ R := (norm_nonneg u).trans hu
  have huB : u ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hu.trans_lt hR1)
  have hzB : z ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hz.trans_lt hR1)
  have hsp := schwarz_pick hg hm huB hzB
  rw [mobius, mobius, norm_div, norm_div] at hsp
  have hden_g_pos : 0 < ‖1 - starRingEnd ℂ (g u) * g z‖ :=
    norm_pos_iff.mpr (one_sub_conj_mul_ne_zero (hm huB) (hm hzB))
  have hden_g_le : ‖1 - starRingEnd ℂ (g u) * g z‖ ≤ 2 := by
    have hgu : ‖g u‖ < 1 := mem_ball_zero_iff.mp (hm huB)
    have hgz : ‖g z‖ < 1 := mem_ball_zero_iff.mp (hm hzB)
    calc ‖1 - starRingEnd ℂ (g u) * g z‖
        ≤ ‖(1 : ℂ)‖ + ‖starRingEnd ℂ (g u) * g z‖ := norm_sub_le _ _
      _ = 1 + ‖g u‖ * ‖g z‖ := by rw [norm_one, norm_mul, RingHomIsometric.norm_map]
      _ ≤ 1 + 1 * 1 := by gcongr
      _ = 2 := by norm_num
  have h1R2 : 0 < 1 - R ^ 2 := by nlinarith
  have hden_ge : 1 - R ^ 2 ≤ ‖1 - starRingEnd ℂ u * z‖ := by
    have htr : ‖(1 : ℂ)‖ - ‖starRingEnd ℂ u * z‖ ≤ ‖1 - starRingEnd ℂ u * z‖ :=
      norm_sub_norm_le _ _
    rw [norm_one, norm_mul, RingHomIsometric.norm_map] at htr
    have hmul : ‖u‖ * ‖z‖ ≤ R ^ 2 := by
      calc ‖u‖ * ‖z‖ ≤ R * R := mul_le_mul hu hz (norm_nonneg z) hR0
        _ = R ^ 2 := (sq R).symm
    linarith
  have hden_pos : 0 < ‖1 - starRingEnd ℂ u * z‖ := h1R2.trans_le hden_ge
  have h1 : ‖g u - g z‖ ≤ ‖u - z‖ / ‖1 - starRingEnd ℂ u * z‖ * ‖1 - starRingEnd ℂ (g u) * g z‖ := by
    rwa [div_le_iff₀ hden_g_pos] at hsp
  have h2 : ‖u - z‖ / ‖1 - starRingEnd ℂ u * z‖ ≤ ‖u - z‖ / (1 - R ^ 2) :=
    div_le_div_of_nonneg_left (norm_nonneg _) h1R2 hden_ge
  calc ‖g z - g u‖ = ‖g u - g z‖ := norm_sub_rev _ _
    _ ≤ ‖u - z‖ / ‖1 - starRingEnd ℂ u * z‖ * ‖1 - starRingEnd ℂ (g u) * g z‖ := h1
    _ ≤ ‖u - z‖ / (1 - R ^ 2) * 2 :=
        mul_le_mul h2 hden_g_le hden_g_pos.le (div_nonneg (norm_nonneg _) h1R2.le)
    _ = 2 / (1 - R ^ 2) * ‖z - u‖ := by rw [norm_sub_rev u z]; ring

/-- Key algebraic identity for radial contraction in pseudo-hyperbolic distance. -/
lemma norm_sq_scale_identity (r : ℝ) (v : ℂ) :
    ‖1 - (r : ℂ) ^ 2 * v‖ ^ 2 - r ^ 2 * ‖1 - v‖ ^ 2 = (1 - r ^ 2) * (1 - r ^ 2 * ‖v‖ ^ 2) := by
  have hr2 : ((r : ℂ) ^ 2).re = r ^ 2 := by simp [sq]
  have hr2i : ((r : ℂ) ^ 2).im = 0 := by simp [sq]
  simp only [Complex.sq_norm, Complex.normSq_apply, sub_re, sub_im, one_re, one_im,
    mul_re, mul_im, hr2, hr2i]
  ring

/-- Radial contraction `z ↦ r * z` contracts `mobius` by `2r / (1 + r^2)`. -/
lemma scale_contraction {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1)
    {u z : ℂ} (hu : u ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    ‖mobius ((r : ℂ) * u) ((r : ℂ) * z)‖ ≤ (2 * r / (1 + r ^ 2)) * ‖mobius u z‖ := by
  have hu' : ‖u‖ < 1 := mem_ball_zero_iff.mp hu
  have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
  set v : ℂ := starRingEnd ℂ u * z
  have hv : ‖v‖ < 1 := by
    rw [norm_mul, RingHomIsometric.norm_map]
    calc ‖u‖ * ‖z‖ ≤ ‖u‖ * 1 := mul_le_mul_of_nonneg_left hz'.le (norm_nonneg u)
      _ = ‖u‖ := mul_one _
      _ < 1 := hu'
  have h1r2 : 0 < 1 + r ^ 2 := by positivity
  have hbound : ‖1 - (r : ℂ) ^ 2 * v‖ ≤ 1 + r ^ 2 := by
    calc ‖1 - (r : ℂ) ^ 2 * v‖ ≤ ‖(1 : ℂ)‖ + ‖(r : ℂ) ^ 2 * v‖ := norm_sub_le _ _
      _ = 1 + r ^ 2 * ‖v‖ := by
          rw [norm_one, norm_mul, norm_pow, Complex.norm_real, Real.norm_of_nonneg hr0.le]
      _ ≤ 1 + r ^ 2 * 1 := by gcongr
      _ = 1 + r ^ 2 := by ring
  have hsq_ineq : r ^ 2 * ‖1 - v‖ ^ 2 ≤ (2 * r / (1 + r ^ 2)) ^ 2 * ‖1 - (r : ℂ) ^ 2 * v‖ ^ 2 := by
    have hid := norm_sq_scale_identity r v
    have hA : (1 - r ^ 2) ^ 2 ≤ (1 - r ^ 2) * (1 - r ^ 2 * ‖v‖ ^ 2) := by
      have h1mr2 : 0 ≤ 1 - r ^ 2 := by nlinarith
      have hv2 : ‖v‖ ^ 2 ≤ 1 := by nlinarith [norm_nonneg v]
      have hcmp : 1 - r ^ 2 ≤ 1 - r ^ 2 * ‖v‖ ^ 2 := by nlinarith
      nlinarith
    have hB : ((1 - r ^ 2) / (1 + r ^ 2)) ^ 2 * ‖1 - (r : ℂ) ^ 2 * v‖ ^ 2 ≤ (1 - r ^ 2) ^ 2 := by
      have hsqb : ‖1 - (r : ℂ) ^ 2 * v‖ ^ 2 ≤ (1 + r ^ 2) ^ 2 :=
        pow_le_pow_left₀ (norm_nonneg _) hbound 2
      rw [div_pow]
      calc (1 - r ^ 2) ^ 2 / (1 + r ^ 2) ^ 2 * ‖1 - (r : ℂ) ^ 2 * v‖ ^ 2
          ≤ (1 - r ^ 2) ^ 2 / (1 + r ^ 2) ^ 2 * (1 + r ^ 2) ^ 2 := by
            gcongr
        _ = (1 - r ^ 2) ^ 2 := div_mul_cancel₀ _ (pow_ne_zero 2 h1r2.ne')
    have hC : 1 - (2 * r / (1 + r ^ 2)) ^ 2 = ((1 - r ^ 2) / (1 + r ^ 2)) ^ 2 := by
      field_simp [h1r2.ne']; ring
    nlinarith
  have hlin : r * ‖1 - v‖ ≤ (2 * r / (1 + r ^ 2)) * ‖1 - (r : ℂ) ^ 2 * v‖ := by
    have h1 : (r * ‖1 - v‖) ^ 2 ≤ ((2 * r / (1 + r ^ 2)) * ‖1 - (r : ℂ) ^ 2 * v‖) ^ 2 := by
      simpa [mul_pow] using hsq_ineq
    have hnn1 : 0 ≤ r * ‖1 - v‖ := mul_nonneg hr0.le (norm_nonneg _)
    have hnn2 : 0 ≤ (2 * r / (1 + r ^ 2)) * ‖1 - (r : ℂ) ^ 2 * v‖ :=
      mul_nonneg (by positivity) (norm_nonneg _)
    nlinarith
  have hruB : (r : ℂ) * u ∈ ball (0 : ℂ) 1 := by
    rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith [norm_nonneg u]
  have hrzB : (r : ℂ) * z ∈ ball (0 : ℂ) 1 := by
    rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith [norm_nonneg z]
  have hden1 : 0 < ‖1 - starRingEnd ℂ u * z‖ :=
    norm_pos_iff.mpr (one_sub_conj_mul_ne_zero hu hz)
  have hden2_eq : 1 - starRingEnd ℂ ((r : ℂ) * u) * ((r : ℂ) * z) = 1 - (r : ℂ) ^ 2 * v := by
    simp only [v, map_mul, Complex.conj_ofReal]
    ring
  have hden2 : 0 < ‖1 - (r : ℂ) ^ 2 * v‖ := by
    rw [← hden2_eq]
    exact norm_pos_iff.mpr (one_sub_conj_mul_ne_zero hruB hrzB)
  rw [mobius, mobius, hden2_eq, norm_div, norm_div]
  have hnum : ‖(r : ℂ) * u - (r : ℂ) * z‖ = r * ‖u - z‖ := by
    rw [← mul_sub, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
  rw [hnum]
  rw [div_le_iff₀ hden2, mul_assoc, mul_comm (‖u - z‖ / ‖1 - v‖), ← mul_assoc]
  rw [← mul_div_assoc, le_div_iff₀ hden1]
  calc r * ‖u - z‖ * ‖1 - v‖ = ‖u - z‖ * (r * ‖1 - v‖) := by ring
    _ ≤ ‖u - z‖ * ((2 * r / (1 + r ^ 2)) * ‖1 - (r : ℂ) ^ 2 * v‖) :=
        mul_le_mul_of_nonneg_left hlin (norm_nonneg _)
    _ = 2 * r / (1 + r ^ 2) * ‖1 - (r : ℂ) ^ 2 * v‖ * ‖u - z‖ := by ring

/-- Every radially shrunk holomorphic self-map `z ↦ r * f z` (`0 < r < 1`) has a fixed point in `𝔻`. -/
lemma exists_fixedPoint_scale {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1) :
    ∃ z ∈ ball (0 : ℂ) 1, (r : ℂ) * f z = z := by
  set g : ℂ → ℂ := fun z => (r : ℂ) * f z
  have hg_maps : MapsTo g (ball 0 1) (ball 0 1) := by
    intro z hz
    rw [mem_ball_zero_iff]
    have hfz : ‖f z‖ < 1 := mem_ball_zero_iff.mp (hm hz)
    simp only [g, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith [norm_nonneg (f z)]
  have hg_norm : ∀ z ∈ ball (0 : ℂ) 1, ‖g z‖ ≤ r := by
    intro z hz
    have hfz : ‖f z‖ < 1 := mem_ball_zero_iff.mp (hm hz)
    simp only [g, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith
  set x : ℕ → ℂ := fun n => g^[n] 0
  have hx_mem : ∀ n, x n ∈ ball (0 : ℂ) 1 := by
    intro n
    induction n with
    | zero => simp [x]
    | succ n ih =>
      simpa [x, Function.iterate_succ_apply'] using hg_maps ih
  have hx_norm : ∀ n, ‖x n‖ ≤ r := by
    intro n
    cases n with
    | zero => simp [x, hr0.le]
    | succ n =>
      simpa [x, Function.iterate_succ_apply'] using hg_norm (x n) (hx_mem n)
  set c : ℝ := 2 * r / (1 + r ^ 2)
  have hc_lt : c < 1 := by
    have hpos : 0 < 1 + r ^ 2 := by positivity
    rw [div_lt_one hpos]
    nlinarith
  have hrho : ∀ n, ‖mobius (x n) (x (n + 1))‖ ≤ c ^ n := by
    intro n
    induction n with
    | zero =>
      simp only [x, zero_add, Function.iterate_zero_apply, Function.iterate_one, pow_zero]
      have : ‖mobius 0 (g 0)‖ = ‖g 0‖ := by simp [mobius]
      rw [this]
      exact (hg_norm 0 (by simp)).trans hr1.le
    | succ n ih =>
      have h1 : x (n + 1) = (r : ℂ) * f (x n) := by
        simp [x, g, Function.iterate_succ_apply']
      have h2 : x (n + 2) = (r : ℂ) * f (x (n + 1)) := by
        simp [x, g, Function.iterate_succ_apply']
      rw [h1, h2]
      have hc0 : 0 ≤ c := by positivity
      calc ‖mobius ((r : ℂ) * f (x n)) ((r : ℂ) * f (x (n + 1)))‖
          ≤ c * ‖mobius (f (x n)) (f (x (n + 1)))‖ :=
            scale_contraction hr0 hr1 (hm (hx_mem n)) (hm (hx_mem (n + 1)))
        _ ≤ c * ‖mobius (x n) (x (n + 1))‖ :=
            mul_le_mul_of_nonneg_left (schwarz_pick hf hm (hx_mem n) (hx_mem (n + 1))) hc0
        _ ≤ c * c ^ n := mul_le_mul_of_nonneg_left ih hc0
        _ = c ^ (n + 1) := by rw [pow_succ']
  have hdist : ∀ n, dist (x n) (x (n + 1)) ≤ 2 * c ^ n := by
    intro n
    rw [dist_eq_norm]
    have hne : 1 - starRingEnd ℂ (x n) * x (n + 1) ≠ 0 :=
      one_sub_conj_mul_ne_zero (hx_mem n) (hx_mem (n + 1))
    have hden_le : ‖1 - starRingEnd ℂ (x n) * x (n + 1)‖ ≤ 2 := by
      have hxn : ‖x n‖ < 1 := mem_ball_zero_iff.mp (hx_mem n)
      have hxn1 : ‖x (n + 1)‖ < 1 := mem_ball_zero_iff.mp (hx_mem (n + 1))
      calc ‖1 - starRingEnd ℂ (x n) * x (n + 1)‖
          ≤ ‖(1 : ℂ)‖ + ‖starRingEnd ℂ (x n) * x (n + 1)‖ := norm_sub_le _ _
        _ = 1 + ‖x n‖ * ‖x (n + 1)‖ := by rw [norm_one, norm_mul, RingHomIsometric.norm_map]
        _ ≤ 1 + 1 * 1 := by gcongr
        _ = 2 := by norm_num
    have hmul : ‖x n - x (n + 1)‖ = ‖mobius (x n) (x (n + 1))‖ * ‖1 - starRingEnd ℂ (x n) * x (n + 1)‖ := by
      rw [mobius, norm_div, div_mul_cancel₀ _ (norm_ne_zero_iff.mpr hne)]
    rw [hmul]
    calc ‖mobius (x n) (x (n + 1))‖ * ‖1 - starRingEnd ℂ (x n) * x (n + 1)‖
        ≤ c ^ n * 2 := mul_le_mul (hrho n) hden_le (norm_nonneg _) (by positivity)
      _ = 2 * c ^ n := mul_comm _ _
  have hcauchy : CauchySeq x := cauchySeq_of_le_geometric c 2 hc_lt hdist
  obtain ⟨z, hz_lim⟩ := cauchySeq_tendsto_of_complete hcauchy
  have hz_norm : ‖z‖ ≤ r :=
    le_of_tendsto (continuous_norm.continuousAt.tendsto.comp hz_lim) (Eventually.of_forall hx_norm)
  have hz_ball : z ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hz_norm.trans_lt hr1)
  have hg_cont : ContinuousAt g z := by
    have hf_cont : ContinuousAt f z :=
      hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hz_ball)
    exact continuousAt_const.mul hf_cont
  have hlim1 : Tendsto (fun n => g (x n)) atTop (𝓝 (g z)) := hg_cont.tendsto.comp hz_lim
  have hlim2 : Tendsto (fun n => g (x n)) atTop (𝓝 z) := by
    have hshift : (fun n => g (x n)) = fun n => x (n + 1) := by
      ext n; simp [x, Function.iterate_succ_apply']
    rw [hshift]
    exact hz_lim.comp (tendsto_add_atTop_nat 1)
  exact ⟨z, hz_ball, tendsto_nhds_unique hlim1 hlim2⟩

/-- Horodisk functional `H_w(z) = ‖w - z‖^2 / (1 - ‖z‖^2)`. -/
noncomputable def horo (w z : ℂ) : ℝ :=
  ‖w - z‖ ^ 2 / (1 - ‖z‖ ^ 2)

/-- Wolff's Lemma: a fixed-point-free holomorphic self-map of `𝔻` preserves every horodisk
centered at some boundary point `w` (`‖w‖ = 1`). -/
lemma wolff_lemma {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z ∈ ball (0 : ℂ) 1, horo w (f z) ≤ horo w z := by
  let r : ℕ → ℝ := fun k => 1 - 1 / ((k : ℝ) + 2)
  have hr0 : ∀ k, 0 < r k := fun k => by
    dsimp [r]
    have h1 : (2 : ℝ) ≤ (k : ℝ) + 2 := by linarith [Nat.cast_nonneg (α := ℝ) k]
    have h2 : 1 / ((k : ℝ) + 2) ≤ 1 / 2 := one_div_le_one_div_of_le (by norm_num) h1
    linarith
  have hr1 : ∀ k, r k < 1 := fun k => by
    dsimp [r]
    have : 0 < 1 / ((k : ℝ) + 2) := by positivity
    linarith
  have hr_lim : Tendsto r atTop (𝓝 1) := by
    have hinv : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 2)) atTop (𝓝 0) := by
      have hadd : Tendsto (fun k : ℕ => (k : ℝ) + 2) atTop atTop :=
        tendsto_natCast_atTop_atTop.atTop_add tendsto_const_nhds
      exact (tendsto_const_nhds (x := (1 : ℝ))).div_atTop hadd
    simpa [r] using tendsto_const_nhds.sub hinv
  have hex : ∀ k, ∃ z ∈ ball (0 : ℂ) 1, (r k : ℂ) * f z = z :=
    fun k => exists_fixedPoint_scale hf hm (hr0 k) (hr1 k)
  choose z hz_ball hz_fix using hex
  have hz_cl : ∀ k, z k ∈ closedBall (0 : ℂ) 1 := fun k => ball_subset_closedBall (hz_ball k)
  obtain ⟨w, hw_cl, φ, hφ_mono, hw_lim⟩ :=
    (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq hz_cl
  have hrφ_lim : Tendsto (fun k => r (φ k)) atTop (𝓝 1) :=
    hr_lim.comp hφ_mono.tendsto_atTop
  have hw_norm : ‖w‖ = 1 := by
    have hle : ‖w‖ ≤ 1 := mem_closedBall_zero_iff.mp hw_cl
    rcases lt_or_eq_of_le hle with hlt | heq
    · exfalso
      have hw_ball : w ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr hlt
      have hf_cont : ContinuousAt f w := hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hw_ball)
      have h1 : Tendsto (fun k => ((r (φ k) : ℝ) : ℂ) * f (z (φ k))) atTop (𝓝 ((1 : ℂ) * f w)) :=
        (Complex.continuous_ofReal.continuousAt.tendsto.comp hrφ_lim).mul
          (hf_cont.tendsto.comp hw_lim)
      have h2 : (fun k => ((r (φ k) : ℝ) : ℂ) * f (z (φ k))) = fun k => z (φ k) := by
        ext k; exact hz_fix (φ k)
      rw [h2, one_mul] at h1
      exact hfix w hw_ball (tendsto_nhds_unique h1 hw_lim)
    · exact heq
  refine ⟨w, hw_norm, fun x hx => ?_⟩
  have hstep : ∀ k,
      ‖1 - starRingEnd ℂ (z (φ k)) * ((r (φ k) : ℂ) * f x)‖ ^ 2 /
          (1 - ‖(r (φ k) : ℂ) * f x‖ ^ 2) ≤
        ‖1 - starRingEnd ℂ (z (φ k)) * x‖ ^ 2 / (1 - ‖x‖ ^ 2) := by
    intro k
    set gk : ℂ → ℂ := fun u => (r (φ k) : ℂ) * f u
    have hgk_diff : DifferentiableOn ℂ gk (ball 0 1) :=
      (differentiableOn_const _).mul hf
    have hgk_maps : MapsTo gk (ball 0 1) (ball 0 1) := fun u hu => by
      rw [mem_ball_zero_iff]
      have hfu : ‖f u‖ < 1 := mem_ball_zero_iff.mp (hm hu)
      simp only [gk, norm_mul, Complex.norm_real, Real.norm_of_nonneg (hr0 (φ k)).le]
      nlinarith [hr1 (φ k), norm_nonneg (f u)]
    have hsp := schwarz_pick_inv hgk_diff hgk_maps (hz_ball (φ k)) hx
    have hfixk : gk (z (φ k)) = z (φ k) := hz_fix (φ k)
    rw [hfixk] at hsp
    have hzk : ‖z (φ k)‖ < 1 := mem_ball_zero_iff.mp (hz_ball (φ k))
    have hpos : 0 < 1 - ‖z (φ k)‖ ^ 2 := by nlinarith [norm_nonneg (z (φ k))]
    have hmul := mul_le_mul_of_nonneg_left hsp hpos.le
    have hleft :
        (1 - ‖z (φ k)‖ ^ 2) *
          (‖1 - starRingEnd ℂ (z (φ k)) * gk x‖ ^ 2 /
            ((1 - ‖z (φ k)‖ ^ 2) * (1 - ‖gk x‖ ^ 2))) =
          ‖1 - starRingEnd ℂ (z (φ k)) * gk x‖ ^ 2 / (1 - ‖gk x‖ ^ 2) := by
      field_simp [hpos.ne']
    have hright :
        (1 - ‖z (φ k)‖ ^ 2) *
          (‖1 - starRingEnd ℂ (z (φ k)) * x‖ ^ 2 /
            ((1 - ‖z (φ k)‖ ^ 2) * (1 - ‖x‖ ^ 2))) =
          ‖1 - starRingEnd ℂ (z (φ k)) * x‖ ^ 2 / (1 - ‖x‖ ^ 2) := by
      field_simp [hpos.ne']
    rw [hleft, hright] at hmul
    exact hmul
  have hx' : ‖x‖ < 1 := mem_ball_zero_iff.mp hx
  have hfx' : ‖f x‖ < 1 := mem_ball_zero_iff.mp (hm hx)
  have h1x : 1 - ‖x‖ ^ 2 ≠ 0 := by nlinarith [norm_nonneg x]
  have h1fx : 1 - ‖f x‖ ^ 2 ≠ 0 := by nlinarith [norm_nonneg (f x)]
  have hconj_lim : Tendsto (fun k => starRingEnd ℂ (z (φ k))) atTop (𝓝 (starRingEnd ℂ w)) :=
    Complex.continuous_conj.continuousAt.tendsto.comp hw_lim
  have hrfx_lim : Tendsto (fun k => ((r (φ k) : ℝ) : ℂ) * f x) atTop (𝓝 (f x)) := by
    simpa using (Complex.continuous_ofReal.continuousAt.tendsto.comp hrφ_lim).mul tendsto_const_nhds
  have hL : Tendsto (fun k => ‖1 - starRingEnd ℂ (z (φ k)) * ((r (φ k) : ℂ) * f x)‖ ^ 2 /
      (1 - ‖(r (φ k) : ℂ) * f x‖ ^ 2)) atTop
      (𝓝 (‖1 - starRingEnd ℂ w * f x‖ ^ 2 / (1 - ‖f x‖ ^ 2))) := by
    refine Tendsto.div ?_ ?_ h1fx
    · exact ((tendsto_const_nhds.sub (hconj_lim.mul hrfx_lim)).norm).pow 2
    · exact tendsto_const_nhds.sub (hrfx_lim.norm.pow 2)
  have hR : Tendsto (fun k => ‖1 - starRingEnd ℂ (z (φ k)) * x‖ ^ 2 / (1 - ‖x‖ ^ 2)) atTop
      (𝓝 (‖1 - starRingEnd ℂ w * x‖ ^ 2 / (1 - ‖x‖ ^ 2))) := by
    refine Tendsto.div ?_ tendsto_const_nhds h1x
    exact ((tendsto_const_nhds.sub (hconj_lim.mul tendsto_const_nhds)).norm).pow 2
  have hlim_le := le_of_tendsto_of_tendsto hL hR (Eventually.of_forall hstep)
  have hnorm_eq : ∀ u : ℂ, ‖1 - starRingEnd ℂ w * u‖ = ‖w - u‖ := fun u => by
    have hww : starRingEnd ℂ w * w = 1 := by
      rw [mul_comm, Complex.mul_conj', hw_norm]; norm_num
    calc ‖1 - starRingEnd ℂ w * u‖ = ‖starRingEnd ℂ w * w - starRingEnd ℂ w * u‖ := by rw [hww]
      _ = ‖starRingEnd ℂ w * (w - u)‖ := by rw [← mul_sub]
      _ = ‖w‖ * ‖w - u‖ := by rw [norm_mul, RingHomIsometric.norm_map]
      _ = ‖w - u‖ := by rw [hw_norm, one_mul]
  simpa [horo, hnorm_eq] using hlim_le

/-- Algebraic identity for horodisk circles when `‖w‖ = 1`. -/
lemma horo_circle_identity {w u : ℂ} {R : ℝ} (hw : ‖w‖ = 1) (h1R : 1 + R ≠ 0) :
    (1 + R) * (‖u - ((1 / (1 + R) : ℝ) : ℂ) * w‖ ^ 2 - (R / (1 + R)) ^ 2) =
      ‖w - u‖ ^ 2 - R * (1 - ‖u‖ ^ 2) := by
  set a : ℝ := 1 / (1 + R)
  have ha_mul : (1 + R) * a = 1 := mul_one_div_cancel h1R
  have hw2 : w.re * w.re + w.im * w.im = 1 := by
    have := Complex.sq_norm w
    rw [hw, one_pow, Complex.normSq_apply] at this
    exact this.symm
  have hca : ((a : ℂ)).re = a := Complex.ofReal_re a
  have hcai : ((a : ℂ)).im = 0 := Complex.ofReal_im a
  simp only [Complex.sq_norm, Complex.normSq_apply, sub_re, sub_im, mul_re, mul_im, hca, hcai]
  have h1 : (1 + R) * ((u.re - (a * w.re - 0 * w.im)) * (u.re - (a * w.re - 0 * w.im)) +
      (u.im - (a * w.im + 0 * w.re)) * (u.im - (a * w.im + 0 * w.re)) - (R / (1 + R)) ^ 2) =
      (1 + R) * (u.re * u.re + u.im * u.im) - 2 * ((1 + R) * a) * (u.re * w.re + u.im * w.im) +
      ((1 + R) * a) * a * (w.re * w.re + w.im * w.im) - R ^ 2 / (1 + R) := by
    field_simp [h1R]
    ring
  rw [h1, ha_mul, hw2]
  have h2 : 1 * a - R ^ 2 / (1 + R) = 1 - R := by
    dsimp [a]
    field_simp [h1R]
    ring
  linarith

/-- Horodisk sublevel set `{z ∈ 𝔻 | horo w z ≤ R}` lies inside the closed Euclidean disk
`closedBall ((1 / (1 + R)) • w) (R / (1 + R))`. -/
lemma horo_le_imp_mem_closedBall {w z : ℂ} {R : ℝ} (hw : ‖w‖ = 1)
    (hz : z ∈ ball (0 : ℂ) 1) (hR : 0 ≤ R) (hle : horo w z ≤ R) :
    z ∈ closedBall (((1 / (1 + R) : ℝ) : ℂ) * w) (R / (1 + R)) := by
  have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
  have h1z : 0 < 1 - ‖z‖ ^ 2 := by nlinarith [norm_nonneg z]
  have h1R : 0 < 1 + R := by linarith
  have h1 : ‖w - z‖ ^ 2 ≤ R * (1 - ‖z‖ ^ 2) := (div_le_iff₀ h1z).mp hle
  have hid := horo_circle_identity (u := z) hw h1R.ne'
  have hsq : ‖z - ((1 / (1 + R) : ℝ) : ℂ) * w‖ ^ 2 ≤ (R / (1 + R)) ^ 2 := by
    nlinarith
  rw [mem_closedBall, dist_eq_norm]
  nlinarith [norm_nonneg (z - ((1 / (1 + R) : ℝ) : ℂ) * w), div_nonneg hR h1R.le]

/-- Every point of the closed horodisk has norm `≤ 1`, and `w` is its unique point of norm `1`. -/
lemma closedBall_horo_props {w u : ℂ} {R : ℝ} (hw : ‖w‖ = 1) (hR : 0 ≤ R)
    (hu : u ∈ closedBall (((1 / (1 + R) : ℝ) : ℂ) * w) (R / (1 + R))) :
    ‖u‖ ≤ 1 ∧ (‖u‖ = 1 → u = w) := by
  have h1R : 0 < 1 + R := by linarith
  rw [mem_closedBall, dist_eq_norm] at hu
  constructor
  · calc ‖u‖ = ‖(u - ((1 / (1 + R) : ℝ) : ℂ) * w) + ((1 / (1 + R) : ℝ) : ℂ) * w‖ := by ring_nf
      _ ≤ ‖u - ((1 / (1 + R) : ℝ) : ℂ) * w‖ + ‖((1 / (1 + R) : ℝ) : ℂ) * w‖ := norm_add_le _ _
      _ ≤ R / (1 + R) + (1 / (1 + R)) := by
          gcongr
          rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg (by positivity), hw, mul_one]
      _ = 1 := by field_simp [h1R.ne']; ring
  · intro hunorm
    have hsq : ‖u - ((1 / (1 + R) : ℝ) : ℂ) * w‖ ^ 2 ≤ (R / (1 + R)) ^ 2 :=
      pow_le_pow_left₀ (norm_nonneg _) hu 2
    have hid := horo_circle_identity (u := u) hw h1R.ne'
    rw [hunorm] at hid
    have hwu : ‖w - u‖ ^ 2 ≤ 0 := by nlinarith
    have hwu0 : ‖w - u‖ = 0 := by nlinarith [norm_nonneg (w - u)]
    exact (sub_eq_zero.mp (norm_eq_zero.mp hwu0)).symm

/-- Cantor diagonalization on a sequence of sequences valued in a compact closed ball. -/
lemma diagonal_subseq {F : ℕ → ℂ → ℂ} (hbd : ∀ k z, z ∈ ball (0 : ℂ) 1 → ‖F k z‖ ≤ 1)
    (q : ℕ → ℂ) (hq : ∀ m, q m ∈ ball (0 : ℂ) 1) :
    ∃ ψ : ℕ → ℕ, StrictMono ψ ∧ ∀ m, ∃ L : ℂ, Tendsto (fun k => F (ψ k) (q m)) atTop (𝓝 L) := by
  have hstep : ∀ (m : ℕ) (α : ℕ → ℕ),
      ∃ β : ℕ → ℕ, StrictMono β ∧ ∃ L : ℂ, Tendsto (fun k => F (α (β k)) (q m)) atTop (𝓝 L) := by
    intro m α
    have hcl : ∀ k, F (α k) (q m) ∈ closedBall (0 : ℂ) 1 := fun k =>
      mem_closedBall_zero_iff.mpr (hbd (α k) (q m) (hq m))
    obtain ⟨L, _, β, hβ_mono, hβ_lim⟩ := (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq hcl
    exact ⟨β, hβ_mono, L, hβ_lim⟩
  let next : (m : ℕ) → (ℕ → ℕ) → ℕ → ℕ := fun m α => Classical.choose (hstep m α)
  have hnext_mono : ∀ (m : ℕ) (α : ℕ → ℕ), StrictMono (next m α) :=
    fun m α => (Classical.choose_spec (hstep m α)).1
  have hnext_conv : ∀ (m : ℕ) (α : ℕ → ℕ), ∃ L, Tendsto (fun k => F (α (next m α k)) (q m)) atTop (𝓝 L) :=
    fun m α => (Classical.choose_spec (hstep m α)).2
  let seq : ℕ → ℕ → ℕ := fun m => Nat.rec (motive := fun _ => ℕ → ℕ) id (fun m α => α ∘ next m α) m
  have hseq_mono : ∀ m, StrictMono (seq m) := by
    intro m
    induction m with
    | zero => exact strictMono_id
    | succ m ih => exact ih.comp (hnext_mono m (seq m))
  have hseq_factor : ∀ m d, ∃ γ : ℕ → ℕ, StrictMono γ ∧ seq (m + d) = seq m ∘ γ := by
    intro m d
    induction d with
    | zero => exact ⟨id, strictMono_id, rfl⟩
    | succ d ih =>
      obtain ⟨γ, hγ, hfac⟩ := ih
      refine ⟨γ ∘ next (m + d) (seq (m + d)), hγ.comp (hnext_mono _ _), ?_⟩
      change seq (m + d) ∘ next (m + d) (seq (m + d)) = seq m ∘ (γ ∘ next (m + d) (seq (m + d)))
      rw [hfac]
      rfl
  let ψ : ℕ → ℕ := fun k => seq k k
  have hψ_mono : StrictMono ψ := by
    refine strictMono_nat_of_lt_succ fun k => ?_
    change seq k k < seq k (next k (seq k) (k + 1))
    apply hseq_mono k
    have hge : k + 1 ≤ next k (seq k) (k + 1) := (hnext_mono k (seq k)).id_le (k + 1)
    omega
  refine ⟨ψ, hψ_mono, fun m => ?_⟩
  obtain ⟨L, hL⟩ := hnext_conv m (seq m)
  refine ⟨L, ?_⟩
  have htail : ∀ k ≥ m + 1, ∃ j ≥ k, ψ k = seq (m + 1) j := by
    intro k hk
    obtain ⟨d, rfl⟩ := Nat.exists_eq_add_of_le hk
    obtain ⟨γ, hγ, hfac⟩ := hseq_factor (m + 1) d
    refine ⟨γ (m + 1 + d), hγ.id_le _, ?_⟩
    change seq (m + 1 + d) (m + 1 + d) = seq (m + 1) (γ (m + 1 + d))
    rw [hfac]; rfl
  rw [Metric.tendsto_atTop] at hL ⊢
  intro ε hε
  obtain ⟨N, hN⟩ := hL ε hε
  refine ⟨max N (m + 1), fun k hk => ?_⟩
  obtain ⟨j, hjk, hψk⟩ := htail k (le_trans (le_max_right N (m + 1)) hk)
  rw [hψk]
  exact hN j (le_trans (le_trans (le_max_left N (m + 1)) hk) hjk)

/-- Montel's Theorem on the unit disk: every sequence of holomorphic self-maps of `𝔻`
has a subsequence converging locally uniformly on `𝔻`. -/
lemma montel_unitBall {F : ℕ → ℂ → ℂ}
    (hdiff : ∀ k, DifferentiableOn ℂ (F k) (ball 0 1))
    (hmaps : ∀ k, MapsTo (F k) (ball 0 1) (ball 0 1)) :
    ∃ (ψ : ℕ → ℕ) (g : ℂ → ℂ), StrictMono ψ ∧
      TendstoLocallyUniformlyOn (fun k => F (ψ k)) g atTop (ball 0 1) := by
  classical
  have : Nonempty (ball (0 : ℂ) 1) := ⟨⟨0, by simp⟩⟩
  obtain ⟨q_sub, hq_dense⟩ := TopologicalSpace.exists_dense_seq (ball (0 : ℂ) 1)
  let q : ℕ → ℂ := fun m => (q_sub m).1
  have hq_mem : ∀ m, q m ∈ ball (0 : ℂ) 1 := fun m => (q_sub m).2
  have hbd : ∀ k z, z ∈ ball (0 : ℂ) 1 → ‖F k z‖ ≤ 1 := fun k z hz =>
    (mem_ball_zero_iff.mp (hmaps k hz)).le
  obtain ⟨ψ, hψ_mono, hconv_q⟩ := diagonal_subseq hbd q hq_mem
  have hcauchy_ball : ∀ R : ℝ, 0 ≤ R → R < 1 →
      ∀ ε > 0, ∃ K, ∀ k ≥ K, ∀ l ≥ K, ∀ z ∈ closedBall (0 : ℂ) R,
        ‖F (ψ k) z - F (ψ l) z‖ < ε := by
    intro R hR0 hR1 ε hε
    set R' : ℝ := (1 + R) / 2
    have hRR' : R < R' := by dsimp [R']; linarith
    have hR'1 : R' < 1 := by dsimp [R']; linarith
    have h1R'2 : 0 < 1 - R' ^ 2 := by nlinarith
    set L : ℝ := 2 / (1 - R' ^ 2)
    have hLpos : 0 < L := by positivity
    set δ : ℝ := ε / (3 * L)
    have hδpos : 0 < δ := by positivity
    let U : ℕ → Set ℂ := fun m => if q m ∈ ball (0 : ℂ) R' then ball (q m) δ else ∅
    have hU_open : ∀ m, IsOpen (U m) := fun m => by
      dsimp [U]; split_ifs <;> [exact isOpen_ball; exact isOpen_empty]
    have hcover : closedBall (0 : ℂ) R ⊆ ⋃ m, U m := by
      intro z hz
      have hzR' : z ∈ ball (0 : ℂ) R' := mem_ball_zero_iff.mpr ((mem_closedBall_zero_iff.mp hz).trans_lt hRR')
      have hopen : IsOpen ((Subtype.val : ball (0 : ℂ) 1 → ℂ) ⁻¹' (ball z δ ∩ ball 0 R')) :=
        (isOpen_ball.inter isOpen_ball).preimage continuous_subtype_val
      have hne : ((Subtype.val : ball (0 : ℂ) 1 → ℂ) ⁻¹' (ball z δ ∩ ball 0 R')).Nonempty :=
        ⟨⟨z, mem_ball_zero_iff.mpr (hR'1.trans_le' (mem_ball_zero_iff.mp hzR').le |> fun _ =>
            (mem_closedBall_zero_iff.mp hz).trans_lt hR1)⟩, mem_ball_self hδpos, hzR'⟩
      obtain ⟨m, hm1, hm2⟩ := hq_dense.exists_mem_open hopen hne
      refine mem_iUnion.mpr ⟨m, ?_⟩
      dsimp [U]
      have hm2' : q m ∈ ball (0 : ℂ) R' := hm2
      simp only [hm2', ↓reduceIte]
      exact mem_ball.mpr (by simpa [dist_comm] using mem_ball.mp hm1)
    obtain ⟨s, hs⟩ := (isCompact_closedBall (0 : ℂ) R).elim_finite_subcover U hU_open hcover
    have hK_each : ∀ m : ℕ, ∃ K, ∀ k ≥ K, ∀ l ≥ K, ‖F (ψ k) (q m) - F (ψ l) (q m)‖ < ε / 3 := by
      intro m
      obtain ⟨Lm, hLm⟩ := hconv_q m
      have hcm := Metric.cauchySeq_iff.mp hLm.cauchySeq (ε / 3) (by positivity)
      obtain ⟨K, hK⟩ := hcm
      exact ⟨K, fun k hk l hl => by simpa [dist_eq_norm] using hK k hk l hl⟩
    choose K_fn hK_fn using hK_each
    refine ⟨s.sup K_fn, fun k hk l hl z hz => ?_⟩
    obtain ⟨m, hms, hzm⟩ := mem_iUnion₂.mp (hs hz)
    dsimp [U] at hzm
    split_ifs at hzm with hqm
    · have hqm_cl : q m ∈ closedBall (0 : ℂ) R' := ball_subset_closedBall hqm
      have hz_cl : z ∈ closedBall (0 : ℂ) R' :=
        closedBall_subset_closedBall hRR'.le hz
      have hlip_k := schwarz_pick_lipschitz (hdiff (ψ k)) (hmaps (ψ k)) hR'1 hqm_cl hz_cl
      have hlip_l := schwarz_pick_lipschitz (hdiff (ψ l)) (hmaps (ψ l)) hR'1 hqm_cl hz_cl
      have hzm_lt : ‖z - q m‖ < δ := by simpa [mem_ball, dist_eq_norm] using hzm
      have h1 : ‖F (ψ k) z - F (ψ k) (q m)‖ < ε / 3 := by
        calc ‖F (ψ k) z - F (ψ k) (q m)‖ ≤ L * ‖z - q m‖ := hlip_k
          _ < L * δ := by gcongr
          _ = ε / 3 := by dsimp [δ]; field_simp [hLpos.ne']
      have h2 : ‖F (ψ k) (q m) - F (ψ l) (q m)‖ < ε / 3 :=
        hK_fn m k (le_trans (Finset.le_sup hms) hk) l (le_trans (Finset.le_sup hms) hl)
      have h3 : ‖F (ψ l) (q m) - F (ψ l) z‖ < ε / 3 := by
        rw [norm_sub_rev]
        calc ‖F (ψ l) z - F (ψ l) (q m)‖ ≤ L * ‖z - q m‖ := hlip_l
          _ < L * δ := by gcongr
          _ = ε / 3 := by dsimp [δ]; field_simp [hLpos.ne']
      calc ‖F (ψ k) z - F (ψ l) z‖
          = ‖(F (ψ k) z - F (ψ k) (q m)) + (F (ψ k) (q m) - F (ψ l) (q m)) +
              (F (ψ l) (q m) - F (ψ l) z)‖ := by ring_nf
        _ ≤ ‖(F (ψ k) z - F (ψ k) (q m)) + (F (ψ k) (q m) - F (ψ l) (q m))‖ +
              ‖F (ψ l) (q m) - F (ψ l) z‖ := norm_add_le _ _
        _ ≤ ‖F (ψ k) z - F (ψ k) (q m)‖ + ‖F (ψ k) (q m) - F (ψ l) (q m)‖ +
              ‖F (ψ l) (q m) - F (ψ l) z‖ := by gcongr; exact norm_add_le _ _
        _ < ε / 3 + ε / 3 + ε / 3 := by linarith
        _ = ε := by ring
    · exact absurd hzm (notMem_empty z)
  have hpt_conv : ∀ z ∈ ball (0 : ℂ) 1, ∃ L : ℂ, Tendsto (fun k => F (ψ k) z) atTop (𝓝 L) := by
    intro z hz
    apply cauchySeq_tendsto_of_complete
    rw [Metric.cauchySeq_iff]
    intro ε hε
    have hzR : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
    obtain ⟨K, hK⟩ := hcauchy_ball ‖z‖ (norm_nonneg z) hzR ε hε
    exact ⟨K, fun k hk l hl => by
      simpa [dist_eq_norm] using hK k hk l hl z (mem_closedBall_zero_iff.mpr le_rfl)⟩
  let g : ℂ → ℂ := fun z => if hz : z ∈ ball (0 : ℂ) 1 then Classical.choose (hpt_conv z hz) else 0
  have hg_lim : ∀ z ∈ ball (0 : ℂ) 1, Tendsto (fun k => F (ψ k) z) atTop (𝓝 (g z)) := by
    intro z hz
    simp only [g, hz, ↓reduceDIte]
    exact Classical.choose_spec (hpt_conv z hz)
  refine ⟨ψ, g, hψ_mono, ?_⟩
  rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
  intro K hK_sub hK_comp
  rw [Metric.tendstoUniformlyOn_iff]
  intro ε hε
  rcases K.eq_empty_or_nonempty with rfl | hK_ne
  · exact Eventually.of_forall fun _ _ hz => absurd hz (notMem_empty _)
  obtain ⟨z₀, hz₀K, hz₀max⟩ := hK_comp.exists_isMaxOn hK_ne continuous_norm.continuousOn
  set R : ℝ := ‖z₀‖
  have hR0 : 0 ≤ R := norm_nonneg z₀
  have hR1 : R < 1 := mem_ball_zero_iff.mp (hK_sub hz₀K)
  have hK_cl : K ⊆ closedBall (0 : ℂ) R := fun z hz =>
    mem_closedBall_zero_iff.mpr (hz₀max hz)
  obtain ⟨N, hN⟩ := hcauchy_ball R hR0 hR1 (ε / 2) (by positivity)
  rw [eventually_atTop]
  refine ⟨N, fun k hk z hz => ?_⟩
  have hle : ‖g z - F (ψ k) z‖ ≤ ε / 2 := by
    have ht : Tendsto (fun l => ‖F (ψ l) z - F (ψ k) z‖) atTop (𝓝 ‖g z - F (ψ k) z‖) :=
      ((hg_lim z (hK_sub hz)).sub tendsto_const_nhds).norm
    refine le_of_tendsto ht ?_
    rw [eventually_atTop]
    exact ⟨N, fun l hl => (hN l hl k hk z (hK_cl hz)).le⟩
  rw [dist_eq_norm]
  linarith

/-- Real part of the Cayley transform `(w + z) / (w - z)` for `‖w‖ = 1`. -/
lemma re_cayley {w z : ℂ} (hw : ‖w‖ = 1) (hz : z ∈ ball (0 : ℂ) 1) :
    ((w + z) / (w - z)).re = (1 - ‖z‖ ^ 2) / ‖w - z‖ ^ 2 := by
  have hne : w - z ≠ 0 := by
    intro h
    have : z = w := (sub_eq_zero.mp h).symm
    have hz1 : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
    rw [this, hw] at hz1
    linarith
  have h1 : (w + z) / (w - z) = (w + z) * starRingEnd ℂ (w - z) / ((‖w - z‖ ^ 2 : ℝ) : ℂ) := by
    have hmul : (w - z) * starRingEnd ℂ (w - z) = ((‖w - z‖ ^ 2 : ℝ) : ℂ) := by
      rw [Complex.mul_conj, Complex.sq_norm]
    rw [div_eq_div_iff hne (by exact_mod_cast pow_ne_zero 2 (norm_ne_zero_iff.mpr hne))]
    calc (w + z) * ((‖w - z‖ ^ 2 : ℝ) : ℂ) = (w + z) * ((w - z) * starRingEnd ℂ (w - z)) := by rw [hmul]
      _ = (w + z) * starRingEnd ℂ (w - z) * (w - z) := by ring
  rw [h1, Complex.div_ofReal_re]
  congr 1
  have hw2 : w.re * w.re + w.im * w.im = 1 := by
    have := Complex.sq_norm w
    rw [hw, one_pow, Complex.normSq_apply] at this
    exact this.symm
  simp only [Complex.sq_norm, Complex.normSq_apply, mul_re, add_re, add_im, sub_re, sub_im,
    conj_re, conj_im]
  linarith

/-- Iterates of a holomorphic self-map of `𝔻` are holomorphic self-maps of `𝔻`. -/
lemma iterate_mapsTo {f : ℂ → ℂ} (hm : MapsTo f (ball 0 1) (ball 0 1)) (n : ℕ) :
    MapsTo (f^[n]) (ball 0 1) (ball 0 1) := by
  induction n with
  | zero => exact mapsTo_id _
  | succ n ih =>
    intro z hz
    simpa [Function.iterate_succ_apply'] using hm (ih hz)

lemma iterate_differentiableOn {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (n : ℕ) :
    DifferentiableOn ℂ (f^[n]) (ball 0 1) := by
  induction n with
  | zero => exact differentiableOn_id
  | succ n ih =>
    have : f^[n + 1] = f ∘ f^[n] := by
      ext z; exact Function.iterate_succ_apply' f n z
    rw [this]
    exact hf.comp ih (iterate_mapsTo hm n)

/-- Every locally uniform subsequential limit of `(f^[n])` on `𝔻` equals the Wolff point `w`. -/
lemma subseq_limit_eq_w {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z)
    {w : ℂ} (hw : ‖w‖ = 1) (hwolff : ∀ z ∈ ball (0 : ℂ) 1, horo w (f z) ≤ horo w z)
    {φ : ℕ → ℕ} (hφ : StrictMono φ) {g : ℂ → ℂ}
    (hg_lim : TendstoLocallyUniformlyOn (fun k => f^[φ k]) g atTop (ball 0 1)) :
    ∀ z ∈ ball (0 : ℂ) 1, g z = w := by
  have hwolff_iter : ∀ n, ∀ z ∈ ball (0 : ℂ) 1, horo w (f^[n] z) ≤ horo w z := by
    intro n
    induction n with
    | zero => intro z _; exact le_rfl
    | succ n ih =>
      intro z hz
      rw [Function.iterate_succ_apply']
      exact (hwolff _ (iterate_mapsTo hm n hz)).trans (ih z hz)
  have hg_diff : DifferentiableOn ℂ g (ball 0 1) :=
    hg_lim.differentiableOn (Eventually.of_forall fun k => iterate_differentiableOn hf hm (φ k))
      isOpen_ball
  have hg_horo : ∀ z ∈ ball (0 : ℂ) 1,
      g z ∈ closedBall (((1 / (1 + horo w z) : ℝ) : ℂ) * w) (horo w z / (1 + horo w z)) := by
    intro z hz
    have hR : 0 ≤ horo w z := by
      dsimp [horo]
      have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
      have : 0 < 1 - ‖z‖ ^ 2 := by nlinarith [norm_nonneg z]
      positivity
    refine isClosed_closedBall.mem_of_tendsto (hg_lim.tendsto_at hz) (Eventually.of_forall fun k => ?_)
    exact horo_le_imp_mem_closedBall hw (iterate_mapsTo hm (φ k) hz) hR (hwolff_iter (φ k) z hz)
  have hg_norm_le : ∀ z ∈ ball (0 : ℂ) 1, ‖g z‖ ≤ 1 := fun z hz => by
    have hR : 0 ≤ horo w z := by
      dsimp [horo]
      have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
      have : 0 < 1 - ‖z‖ ^ 2 := by nlinarith [norm_nonneg z]
      positivity
    exact (closedBall_horo_props hw hR (hg_horo z hz)).1
  have hg_eq_w_of_norm : ∀ z ∈ ball (0 : ℂ) 1, ‖g z‖ = 1 → g z = w := fun z hz h1 => by
    have hR : 0 ≤ horo w z := by
      dsimp [horo]
      have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
      have : 0 < 1 - ‖z‖ ^ 2 := by nlinarith [norm_nonneg z]
      positivity
    exact (closedBall_horo_props hw hR (hg_horo z hz)).2 h1
  by_cases hmax : ∃ z₀ ∈ ball (0 : ℂ) 1, ‖g z₀‖ = 1
  · obtain ⟨z₀, hz₀, hz₀_norm⟩ := hmax
    have hisMax : IsMaxOn (norm ∘ g) (ball 0 1) z₀ := fun z hz => by
      change ‖g z‖ ≤ ‖g z₀‖
      rw [hz₀_norm]
      exact hg_norm_le z hz
    have heq := Complex.eqOn_of_isPreconnected_of_isMaxOn_norm
      (convex_ball (0 : ℂ) 1).isPreconnected isOpen_ball hg_diff hz₀ hisMax
    intro z hz
    have hgz : g z = g z₀ := heq hz
    rw [hgz, hg_eq_w_of_norm z₀ hz₀ hz₀_norm]
  · exfalso
    push Not at hmax
    have hg_maps : MapsTo g (ball 0 1) (ball 0 1) := fun z hz =>
      mem_ball_zero_iff.mpr ((hg_norm_le z hz).lt_of_ne (hmax z hz))
    by_cases hconst : ∃ c, ∀ z ∈ ball (0 : ℂ) 1, g z = c
    · obtain ⟨c, hc⟩ := hconst
      have hc_ball : c ∈ ball (0 : ℂ) 1 := by
        rw [← hc 0 (by simp)]
        exact hg_maps (by simp)
      have hf_cont : ContinuousAt f c :=
        hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hc_ball)
      have hlim0 : Tendsto (fun k => f^[φ k] 0) atTop (𝓝 c) := by
        simpa [hc 0 (by simp)] using hg_lim.tendsto_at (show (0 : ℂ) ∈ ball 0 1 by simp)
      have hlim1 : Tendsto (fun k => f (f^[φ k] 0)) atTop (𝓝 (f c)) :=
        hf_cont.tendsto.comp hlim0
      have hlim2 : Tendsto (fun k => f^[φ k] (f 0)) atTop (𝓝 c) := by
        have hf0 : f 0 ∈ ball (0 : ℂ) 1 := hm (by simp)
        simpa [hc (f 0) hf0] using hg_lim.tendsto_at hf0
      have hcomm : (fun k => f (f^[φ k] 0)) = fun k => f^[φ k] (f 0) := by
        ext k
        rw [← Function.iterate_succ_apply' f (φ k) 0, Function.iterate_succ_apply f (φ k) 0]
      rw [hcomm] at hlim1
      exact hfix c hc_ball (tendsto_nhds_unique hlim1 hlim2)
    · -- Non-constant `g : 𝔻 → 𝔻`: extract limit `h` of `f^[φ (k+1) - φ k]`
      let m : ℕ → ℕ := fun k => φ (k + 1) - φ k
      have hm_pos : ∀ k, 1 ≤ m k := fun k => by
        dsimp [m]
        have : φ k < φ (k + 1) := hφ (Nat.lt_succ_self k)
        omega
      have hm_add : ∀ k, m k + φ k = φ (k + 1) := fun k => by
        dsimp [m]
        have : φ k < φ (k + 1) := hφ (Nat.lt_succ_self k)
        omega
      obtain ⟨ψ, h, hψ_mono, hh_lim⟩ := montel_unitBall
        (fun k => iterate_differentiableOn hf hm (m k))
        (fun k => iterate_mapsTo hm (m k))
      have hh_diff : DifferentiableOn ℂ h (ball 0 1) :=
        hh_lim.differentiableOn
          (Eventually.of_forall fun j => iterate_differentiableOn hf hm (m (ψ j))) isOpen_ball
      -- Show `h (g z) = g z` for all `z ∈ ball 0 1`
      have hhg : ∀ z ∈ ball (0 : ℂ) 1, h (g z) = g z := by
        intro z hz
        have hgz : g z ∈ ball (0 : ℂ) 1 := hg_maps hz
        obtain ⟨δ, hδpos, hδsub⟩ := Metric.isOpen_iff.mp isOpen_ball (g z) hgz
        have hcl_sub : closedBall (g z) (δ / 2) ⊆ ball (0 : ℂ) 1 :=
          (closedBall_subset_ball (by linarith)).trans hδsub
        have hunif : TendstoUniformlyOn (fun j => f^[m (ψ j)]) h atTop (closedBall (g z) (δ / 2)) :=
          (tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball).mp hh_lim _ hcl_sub
            (isCompact_closedBall _ _)
        have h1 : Tendsto (fun j => f^[φ (ψ j)] z) atTop (𝓝 (g z)) :=
          (hg_lim.tendsto_at hz).comp hψ_mono.tendsto_atTop
        have h2 : Tendsto (fun j => f^[m (ψ j)] (f^[φ (ψ j)] z)) atTop (𝓝 (h (g z))) := by
          rw [Metric.tendsto_atTop]
          intro ε hε
          have hh_cont : ContinuousAt h (g z) :=
            hh_diff.continuousOn.continuousAt (isOpen_ball.mem_nhds hgz)
          obtain ⟨η, hηpos, hη⟩ := Metric.continuousAt_iff.mp hh_cont (ε / 2) (by positivity)
          have hη' : 0 < min η (δ / 2) := lt_min hηpos (by positivity)
          have hev1 : ∀ᶠ j in atTop, dist (f^[φ (ψ j)] z) (g z) < min η (δ / 2) :=
            (Metric.tendsto_atTop.mp h1) (min η (δ / 2)) hη' |> fun ⟨N, hN⟩ =>
              eventually_atTop.mpr ⟨N, hN⟩
          have hev2 : ∀ᶠ j in atTop, ∀ u ∈ closedBall (g z) (δ / 2),
              dist (h u) (f^[m (ψ j)] u) < ε / 2 :=
            Metric.tendstoUniformlyOn_iff.mp hunif (ε / 2) (by positivity)
          obtain ⟨N, hN⟩ := eventually_atTop.mp (hev1.and hev2)
          refine ⟨N, fun j hj => ?_⟩
          obtain ⟨hd1, hd2⟩ := hN j hj
          have hmem : f^[φ (ψ j)] z ∈ closedBall (g z) (δ / 2) :=
            mem_closedBall.mpr ((lt_of_lt_of_le hd1 (min_le_right _ _)).le)
          have ha : dist (f^[m (ψ j)] (f^[φ (ψ j)] z)) (h (f^[φ (ψ j)] z)) < ε / 2 := by
            rw [dist_comm]; exact hd2 _ hmem
          have hb : dist (h (f^[φ (ψ j)] z)) (h (g z)) < ε / 2 :=
            hη (lt_of_lt_of_le hd1 (min_le_left _ _))
          exact (dist_triangle _ _ _).trans_lt (by linarith)
        have h3 : (fun j => f^[m (ψ j)] (f^[φ (ψ j)] z)) = fun j => f^[φ (ψ j + 1)] z := by
          ext j
          rw [← Function.iterate_add_apply, hm_add (ψ j)]
        rw [h3] at h2
        have h4 : Tendsto (fun j => f^[φ (ψ j + 1)] z) atTop (𝓝 (g z)) :=
          (hg_lim.tendsto_at hz).comp
            ((tendsto_add_atTop_nat 1).comp hψ_mono.tendsto_atTop)
        exact tendsto_nhds_unique h2 h4
      -- By Open Mapping Theorem and Identity Theorem, `h = id` on `ball 0 1`
      have hg_ana : AnalyticOnNhd ℂ g (ball 0 1) := hg_diff.analyticOnNhd isOpen_ball
      have hh_ana : AnalyticOnNhd ℂ h (ball 0 1) := hh_diff.analyticOnNhd isOpen_ball
      have hg_open : IsOpen (g '' ball 0 1) :=
        ((hg_ana.is_constant_or_isOpen (convex_ball (0 : ℂ) 1).isPreconnected).resolve_left hconst)
          (ball 0 1) Subset.rfl isOpen_ball
      have hg0_mem : g 0 ∈ g '' ball 0 1 := ⟨0, by simp, rfl⟩
      have hev_eq : ∀ᶠ u in 𝓝 (g 0), h u = u := by
        filter_upwards [hg_open.mem_nhds hg0_mem] with u hu
        obtain ⟨z, hz, rfl⟩ := hu
        exact hhg z hz
      have hh_id : EqOn h id (ball 0 1) :=
        hh_ana.eqOn_of_preconnected_of_eventuallyEq analyticOnNhd_id
          (convex_ball (0 : ℂ) 1).isPreconnected (hg_maps (by simp)) hev_eq
      -- Therefore `horo w (f z) = horo w z` for all `z ∈ ball 0 1`
      have hhoro_eq : ∀ z ∈ ball (0 : ℂ) 1, horo w (f z) = horo w z := by
        intro z hz
        apply le_antisymm (hwolff z hz)
        have hstep : ∀ j, horo w (f^[m (ψ j)] z) ≤ horo w (f z) := by
          intro j
          have hm1 : m (ψ j) = (m (ψ j) - 1) + 1 := by have := hm_pos (ψ j); omega
          rw [hm1, Function.iterate_succ_apply]
          exact hwolff_iter (m (ψ j) - 1) (f z) (hm hz)
        have hlim_z : Tendsto (fun j => f^[m (ψ j)] z) atTop (𝓝 z) := by
          simpa [hh_id hz] using hh_lim.tendsto_at hz
        have hhoro_cont : ContinuousAt (horo w) z := by
          have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
          have h1z : 1 - ‖z‖ ^ 2 ≠ 0 := by nlinarith [norm_nonneg z]
          exact (((continuousAt_const.sub continuousAt_id).norm.pow 2).div
            (continuousAt_const.sub (continuousAt_id.norm.pow 2)) h1z)
        exact le_of_tendsto (hhoro_cont.tendsto.comp hlim_z) (Eventually.of_forall hstep)
      -- Cayley transform difference has identically zero real part, hence is constant
      set Φ : ℂ → ℂ := fun z => (w + f z) / (w - f z) - (w + z) / (w - z)
      have hne_w : ∀ u ∈ ball (0 : ℂ) 1, w - u ≠ 0 := fun u hu h => by
        have : u = w := (sub_eq_zero.mp h).symm
        have hu' : ‖u‖ < 1 := mem_ball_zero_iff.mp hu
        rw [this, hw] at hu'
        linarith
      have hΦ_diff : DifferentiableOn ℂ Φ (ball 0 1) := by
        refine DifferentiableOn.sub ?_ ?_
        · exact ((differentiableOn_const w).add hf).div
            ((differentiableOn_const w).sub hf) (fun z hz => hne_w (f z) (hm hz))
        · exact ((differentiableOn_const w).add differentiableOn_id).div
            ((differentiableOn_const w).sub differentiableOn_id) hne_w
      have hΦ_re : ∀ z ∈ ball (0 : ℂ) 1, (Φ z).re = 0 := by
        intro z hz
        simp only [Φ, sub_re, re_cayley hw (hm hz), re_cayley hw hz]
        have hinv : ∀ u ∈ ball (0 : ℂ) 1, (1 - ‖u‖ ^ 2) / ‖w - u‖ ^ 2 = (horo w u)⁻¹ := fun u _ => by
          rw [horo, inv_div]
        rw [hinv (f z) (hm hz), hinv z hz, hhoro_eq z hz, sub_self]
      have hball_conn : IsConnected (ball (0 : ℂ) 1) :=
        ⟨⟨0, by simp⟩, (convex_ball (0 : ℂ) 1).isPreconnected⟩
      obtain ⟨c, hc⟩ :=
        (hΦ_diff.analyticOnNhd isOpen_ball).eq_const_of_re_eq_const hΦ_re isOpen_ball hball_conn
      have hc_ne : c ≠ 0 := by
        intro hc0
        have h0 := hc 0 (by simp)
        rw [hc0] at h0
        have h1 : (w + f 0) / (w - f 0) = (w + 0) / (w - 0) := sub_eq_zero.mp h0
        have hw0 : w ≠ 0 := by intro h; rw [h, norm_zero] at hw; norm_num at hw
        have hwf0 : w - f 0 ≠ 0 := hne_w (f 0) (hm (by simp))
        simp only [add_zero, sub_zero, div_self hw0] at h1
        have h2 : w + f 0 = w - f 0 := (div_eq_one_iff_eq hwf0).mp h1
        have hf0 : f 0 = 0 := by
          have : (2 : ℂ) * f 0 = 0 := by linear_combination h2
          exact (mul_eq_zero.mp this).resolve_left (by norm_num)
        exact hfix 0 (by simp) hf0
      have hiter_cayley : ∀ n : ℕ, (w + f^[n] 0) / (w - f^[n] 0) = 1 + (n : ℂ) * c := by
        intro n
        induction n with
        | zero =>
          have hw0 : w ≠ 0 := by intro h; rw [h, norm_zero] at hw; norm_num at hw
          simp [div_self hw0]
        | succ n ih =>
          have hmem : f^[n] 0 ∈ ball (0 : ℂ) 1 := iterate_mapsTo hm n (by simp)
          have hstep := hc (f^[n] 0) hmem
          dsimp [Φ] at hstep
          rw [Function.iterate_succ_apply']
          calc (w + f (f^[n] 0)) / (w - f (f^[n] 0))
              = ((w + f (f^[n] 0)) / (w - f (f^[n] 0)) - (w + f^[n] 0) / (w - f^[n] 0)) +
                  (w + f^[n] 0) / (w - f^[n] 0) := by ring
            _ = c + (1 + (n : ℂ) * c) := by rw [hstep, ih]
            _ = 1 + ((n + 1 : ℕ) : ℂ) * c := by push_cast; ring
      -- At `n = φ k`: LHS converges to `(w + g 0) / (w - g 0)`, while RHS has norm → ∞
      have hlim_lhs : Tendsto (fun k => (w + f^[φ k] 0) / (w - f^[φ k] 0)) atTop
          (𝓝 ((w + g 0) / (w - g 0))) := by
        have h0 := hg_lim.tendsto_at (show (0 : ℂ) ∈ ball 0 1 by simp)
        exact (tendsto_const_nhds.add h0).div (tendsto_const_nhds.sub h0)
          (hne_w (g 0) (hg_maps (by simp)))
      have hlim_norm : Tendsto (fun k => ‖1 + ((φ k : ℕ) : ℂ) * c‖) atTop
          (𝓝 ‖(w + g 0) / (w - g 0)‖) := by
        simpa only [hiter_cayley] using hlim_lhs.norm
      obtain ⟨N, hN⟩ := (Metric.tendsto_atTop.mp hlim_norm) 1 zero_lt_one
      have hcpos : 0 < ‖c‖ := norm_pos_iff.mpr hc_ne
      obtain ⟨M, hM⟩ := exists_nat_gt ((‖(w + g 0) / (w - g 0)‖ + 2) / ‖c‖)
      set k : ℕ := max N M
      have hlt : ‖1 + ((φ k : ℕ) : ℂ) * c‖ < ‖(w + g 0) / (w - g 0)‖ + 1 := by
        have h1 := hN k (le_max_left N M)
        rw [Real.dist_eq] at h1
        linarith [(abs_lt.mp h1).2]
      have hge : ((φ k : ℕ) : ℝ) * ‖c‖ - 1 ≤ ‖1 + ((φ k : ℕ) : ℂ) * c‖ := by
        have htr := norm_sub_norm_le (((φ k : ℕ) : ℂ) * c) (-1)
        simp only [sub_neg_eq_add, norm_neg, norm_one, norm_mul, Complex.norm_natCast] at htr
        rw [add_comm]
        exact htr
      have hφk : (M : ℝ) ≤ (φ k : ℝ) := by
        exact_mod_cast (le_max_right N M).trans (hφ.id_le k)
      have hbig : ‖(w + g 0) / (w - g 0)‖ + 2 < ((φ k : ℕ) : ℝ) * ‖c‖ := by
        have h1 : ‖(w + g 0) / (w - g 0)‖ + 2 < (M : ℝ) * ‖c‖ := (div_lt_iff₀ hcpos).mp hM
        have h2 : (M : ℝ) * ‖c‖ ≤ (φ k : ℝ) * ‖c‖ := mul_le_mul_of_nonneg_right hφk hcpos.le
        linarith
      linarith

end Problem7Aux

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  obtain ⟨w, hw, hwolff⟩ := Problem7Aux.wolff_lemma hf hm hfix
  refine ⟨w, hw, ?_⟩
  rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
  intro K hK_sub hK_comp
  by_contra hnot
  rw [Metric.tendstoUniformlyOn_iff] at hnot
  push Not at hnot
  obtain ⟨ε, hε, hfreq⟩ := hnot
  have hstep : ∀ N : ℕ, ∃ n ≥ N, ∃ z ∈ K, ε ≤ dist w (f^[n] z) :=
    Filter.frequently_atTop.mp hfreq
  -- Build strictly increasing `φ : ℕ → ℕ` and points `z k ∈ K` with `ε ≤ dist w (f^[φ k] (z k))`
  let pick : ℕ → ℕ := fun N => Classical.choose (hstep N)
  have hpick_ge : ∀ N, N ≤ pick N := fun N => (Classical.choose_spec (hstep N)).1
  have hpick_ex : ∀ N, ∃ z ∈ K, ε ≤ dist w (f^[pick N] z) :=
    fun N => (Classical.choose_spec (hstep N)).2
  let φ : ℕ → ℕ := Nat.rec (pick 0) (fun _ prev => pick (prev + 1))
  have hφ_mono : StrictMono φ := by
    refine strictMono_nat_of_lt_succ fun k => ?_
    change φ k < pick (φ k + 1)
    have := hpick_ge (φ k + 1)
    omega
  have hφ_ex : ∀ k, ∃ z ∈ K, ε ≤ dist w (f^[φ k] z) := by
    intro k
    cases k with
    | zero => exact hpick_ex 0
    | succ k => exact hpick_ex (φ k + 1)
  choose z hzK hz_dist using hφ_ex
  obtain ⟨ψ, g, hψ_mono, hg_lim⟩ := Problem7Aux.montel_unitBall
    (fun k => Problem7Aux.iterate_differentiableOn hf hm (φ k))
    (fun k => Problem7Aux.iterate_mapsTo hm (φ k))
  have hg_eq : ∀ u ∈ Metric.ball (0 : ℂ) 1, g u = w :=
    Problem7Aux.subseq_limit_eq_w hf hm hfix hw hwolff (hφ_mono.comp hψ_mono) hg_lim
  have hunif : TendstoUniformlyOn (fun j => f^[φ (ψ j)]) (fun _ => w) atTop K := by
    have h1 := (tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball).mp hg_lim K hK_sub hK_comp
    exact h1.congr_right fun u hu => hg_eq u (hK_sub hu)
  obtain ⟨N, hN⟩ := eventually_atTop.mp (Metric.tendstoUniformlyOn_iff.mp hunif ε hε)
  have hlt := hN N le_rfl (z (ψ N)) (hzK (ψ N))
  linarith [hz_dist (ψ N)]
