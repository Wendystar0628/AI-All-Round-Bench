import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.AbsMax
import Mathlib.Analysis.Complex.CauchyIntegral
import Mathlib.Analysis.SpecialFunctions.ExpDeriv
import Mathlib.Analysis.SpecificLimits.Basic

open Complex Metric Filter Topology Set
open scoped ComplexConjugate

/-- The disk automorphism exchanging `0` and `a`. -/
noncomputable def mob (a z : ℂ) : ℂ := (a - z) / (1 - conj a * z)

lemma mob_den_ne {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : 1 - conj a * z ≠ 0 := by
  intro h
  have h1 : conj a * z = 1 := (sub_eq_zero.mp h).symm
  have h2 : ‖conj a * z‖ = 1 := by rw [h1, norm_one]
  rw [norm_mul, Complex.norm_conj] at h2
  have h3 : ‖a‖ * ‖z‖ < 1 :=
    mul_lt_one_of_nonneg_of_lt_one_left (norm_nonneg _) ha hz.le
  linarith

lemma mob_identity (a z : ℂ) :
    normSq (1 - conj a * z) - normSq (a - z) = (1 - normSq a) * (1 - normSq z) := by
  simp only [normSq_apply, Complex.sub_re, Complex.sub_im, Complex.mul_re, Complex.mul_im,
    Complex.conj_re, Complex.conj_im, Complex.one_re, Complex.one_im]
  ring

lemma normSq_lt_one {z : ℂ} (hz : ‖z‖ < 1) : normSq z < 1 := by
  rw [normSq_eq_norm_sq]
  exact pow_lt_one₀ (norm_nonneg _) hz two_ne_zero

lemma one_sub_mob {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    1 - normSq (mob a z) = (1 - normSq a) * (1 - normSq z) / normSq (1 - conj a * z) := by
  have h : normSq (1 - conj a * z) ≠ 0 := (normSq_pos.mpr (mob_den_ne ha hz)).ne'
  rw [mob, normSq_div, ← mob_identity, sub_div, div_self h]

lemma mob_norm_lt {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : ‖mob a z‖ < 1 := by
  have h1 : 0 < 1 - normSq (mob a z) := by
    rw [one_sub_mob ha hz]
    have h2 := normSq_lt_one ha
    have h3 := normSq_lt_one hz
    exact div_pos (mul_pos (by linarith) (by linarith)) (normSq_pos.mpr (mob_den_ne ha hz))
  rw [normSq_eq_norm_sq] at h1
  by_contra h
  push Not at h
  have := one_le_pow₀ (n := 2) h
  linarith

lemma mob_self (a : ℂ) : mob a a = 0 := by simp [mob]

lemma mob_zero (a : ℂ) : mob a 0 = a := by simp [mob]

lemma mob_mob {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : mob a (mob a z) = z := by
  have h1 := mob_den_ne ha hz
  have h2 := mob_den_ne ha (mob_norm_lt ha hz)
  have h3 : (1 : ℂ) - conj a * a ≠ 0 := mob_den_ne ha ha
  unfold mob at h2 ⊢
  rw [div_eq_iff h2]
  have e1 : a - (a - z) / (1 - conj a * z) = z * (1 - conj a * a) / (1 - conj a * z) := by
    rw [eq_div_iff h1, sub_mul, div_mul_cancel₀ _ h1]
    ring
  have e2 : 1 - conj a * ((a - z) / (1 - conj a * z))
      = (1 - conj a * a) / (1 - conj a * z) := by
    rw [eq_div_iff h1, sub_mul, mul_assoc, div_mul_cancel₀ _ h1]
    ring
  rw [e1, e2, mul_div_assoc]

lemma mob_differentiableOn {a : ℂ} (ha : ‖a‖ < 1) : DifferentiableOn ℂ (mob a) (ball 0 1) := by
  unfold mob
  refine DifferentiableOn.div (by fun_prop) (by fun_prop) fun z hz => ?_
  exact mob_den_ne ha (mem_ball_zero_iff.mp hz)

lemma schwarz_pick {g : ℂ → ℂ} (hg : DifferentiableOn ℂ g (ball 0 1))
    (hm : MapsTo g (ball 0 1) (ball 0 1)) {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) :
    ‖mob (g b) (g a)‖ ≤ ‖mob b a‖ := by
  have hlt : ∀ z : ℂ, ‖z‖ < 1 → ‖g z‖ < 1 := fun z hz =>
    mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr hz))
  have hmb : MapsTo (mob b) (ball 0 1) (ball 0 1) := fun z hz =>
    mem_ball_zero_iff.mpr (mob_norm_lt hb (mem_ball_zero_iff.mp hz))
  set G := mob (g b) ∘ g ∘ mob b with hG
  have hGd : DifferentiableOn ℂ G (ball 0 1) :=
    (mob_differentiableOn (hlt b hb)).comp (hg.comp (mob_differentiableOn hb) hmb) (hm.comp hmb)
  have hGm : MapsTo G (ball 0 1) (closedBall 0 1) := by
    intro z hz
    rw [mem_closedBall_zero_iff]
    exact (mob_norm_lt (hlt b hb) (mem_ball_zero_iff.mp (hm (hmb hz)))).le
  have hG0 : G 0 = 0 := by
    simp only [hG, Function.comp_apply, mob_zero, mob_self]
  have h := Complex.norm_le_norm_of_mapsTo_ball hGd hGm hG0 (mob_norm_lt hb ha)
  simpa only [hG, Function.comp_apply, mob_mob hb ha] using h

/-- Multiplication by `r < 1` strictly contracts the pseudo-hyperbolic distance. -/
lemma mob_smul_le {r : ℝ} (hr0 : 0 ≤ r) (hr1 : r < 1) {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) :
    ‖mob (r * b) (r * a)‖ ≤ (2 * r / (1 + r ^ 2)) * ‖mob b a‖ := by
  have hrn : ‖(r : ℂ)‖ = r := by rw [Complex.norm_real, Real.norm_of_nonneg hr0]
  have hra : ‖(r : ℂ) * a‖ < 1 := by
    rw [norm_mul, hrn]
    exact mul_lt_one_of_nonneg_of_lt_one_left hr0 hr1 ha.le
  have hrb : ‖(r : ℂ) * b‖ < 1 := by
    rw [norm_mul, hrn]
    exact mul_lt_one_of_nonneg_of_lt_one_left hr0 hr1 hb.le
  have h1 := mob_den_ne hb ha
  have h2 := mob_den_ne hrb hra
  set x := conj b * a with hx
  have hx1 : ‖x‖ < 1 := by
    rw [hx, norm_mul, Complex.norm_conj]
    exact mul_lt_one_of_nonneg_of_lt_one_left (norm_nonneg _) hb ha.le
  have e : conj ((r : ℂ) * b) * ((r : ℂ) * a) = (r : ℂ) ^ 2 * x := by
    rw [map_mul, Complex.conj_ofReal, hx]
    ring
  have key : (1 + r ^ 2) * ‖1 - x‖ ≤ 2 * ‖1 - (r : ℂ) ^ 2 * x‖ := by
    refine le_of_sq_le_sq ?_ (by positivity)
    rw [mul_pow, mul_pow, ← normSq_eq_norm_sq, ← normSq_eq_norm_sq]
    have e1 : normSq (1 - x) = 1 - 2 * x.re + normSq x := by
      simp only [normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re, Complex.one_im]
      ring
    have e2 : normSq (1 - (r : ℂ) ^ 2 * x) = 1 - 2 * r ^ 2 * x.re + r ^ 4 * normSq x := by
      rw [← Complex.ofReal_pow]
      simp only [normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re, Complex.one_im,
        Complex.re_ofReal_mul, Complex.im_ofReal_mul]
      ring
    rw [e1, e2, normSq_eq_norm_sq]
    have h3 := abs_le.mp (Complex.abs_re_le_norm x)
    have h4 : 0 ≤ ‖x‖ := norm_nonneg _
    have h5 : 0 ≤ 1 - r ^ 2 := by nlinarith
    have h6 : 0 ≤ (3 + r ^ 2) + 2 * (1 - r ^ 2) * x.re - (1 + 3 * r ^ 2) * ‖x‖ ^ 2 := by
      have h7 : 0 ≤ (1 - ‖x‖) * ((3 + r ^ 2) + (1 + 3 * r ^ 2) * ‖x‖) :=
        mul_nonneg (by linarith) (by positivity)
      have h8 : 0 ≤ (1 - r ^ 2) * (x.re + ‖x‖) := mul_nonneg h5 (by linarith [h3.1])
      nlinarith
    nlinarith [mul_nonneg h5 h6]
  unfold mob
  rw [e, ← mul_sub, norm_div, norm_div, norm_mul, hrn, ← hx]
  have h3 : 0 < ‖1 - x‖ := norm_pos_iff.mpr h1
  have h4 : 0 < ‖1 - (r : ℂ) ^ 2 * x‖ := norm_pos_iff.mpr (e ▸ h2)
  rw [div_mul_div_comm, div_le_div_iff₀ h4 (by positivity)]
  have h5 := mul_le_mul_of_nonneg_left key (mul_nonneg hr0 (norm_nonneg (b - a)))
  nlinarith

lemma exists_fixed {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) {r : ℝ} (hr0 : 0 ≤ r) (hr1 : r < 1) :
    ∃ z : ℂ, ‖z‖ < 1 ∧ (r : ℂ) * f z = z := by
  have hlt : ∀ z : ℂ, ‖z‖ < 1 → ‖f z‖ < 1 := fun z hz =>
    mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr hz))
  have hrn : ‖(r : ℂ)‖ = r := by rw [Complex.norm_real, Real.norm_of_nonneg hr0]
  set g : ℂ → ℂ := fun z => r * f z with hg
  have hgr : ∀ z : ℂ, ‖z‖ < 1 → ‖g z‖ ≤ r := by
    intro z hz
    simp only [hg, norm_mul, hrn]
    exact mul_le_of_le_one_right hr0 (hlt z hz).le
  set a : ℕ → ℂ := fun n => g^[n] 0 with ha
  have hsucc : ∀ n, a (n + 1) = g (a n) := fun n => by
    simp only [ha, Function.iterate_succ_apply']
  have han : ∀ n, ‖a n‖ < 1 := by
    intro n
    induction n with
    | zero => simp [ha]
    | succ n ih =>
      rw [hsucc]
      exact lt_of_le_of_lt (hgr _ ih) hr1
  have har : ∀ n, ‖a n‖ ≤ r := by
    intro n
    cases n with
    | zero => simpa [ha] using hr0
    | succ n =>
      rw [hsucc]
      exact hgr _ (han n)
  set k := 2 * r / (1 + r ^ 2) with hk
  have hk0 : 0 ≤ k := by positivity
  have hk1 : k < 1 := by
    rw [hk, div_lt_one (by positivity)]
    nlinarith [mul_pos (sub_pos.mpr hr1) (sub_pos.mpr hr1)]
  have hrho : ∀ n, ‖mob (a n) (a (n + 1))‖ ≤ k ^ n := by
    intro n
    induction n with
    | zero =>
      rw [pow_zero]
      exact (mob_norm_lt (han 0) (han 1)).le
    | succ n ih =>
      rw [hsucc (n + 1)]
      conv_lhs => arg 1; arg 1; rw [hsucc n]
      simp only [hg]
      rw [pow_succ']
      refine le_trans (mob_smul_le hr0 hr1 (hlt _ (han (n + 1))) (hlt _ (han n))) ?_
      exact mul_le_mul_of_nonneg_left
        (le_trans (schwarz_pick hf hm (han (n + 1)) (han n)) ih) hk0
  have hdist : ∀ n, dist (a n) (a (n + 1)) ≤ 2 * k ^ n := by
    intro n
    have h1 := mob_den_ne (han n) (han (n + 1))
    have h2 : a n - a (n + 1)
        = mob (a n) (a (n + 1)) * (1 - conj (a n) * a (n + 1)) := by
      rw [mob, div_mul_cancel₀ _ h1]
    have h3 : ‖1 - conj (a n) * a (n + 1)‖ ≤ 2 := by
      refine le_trans (norm_sub_le _ _) ?_
      rw [norm_one, norm_mul, Complex.norm_conj]
      have := mul_le_one₀ (han n).le (norm_nonneg _) (han (n + 1)).le
      linarith
    rw [dist_eq_norm, h2, norm_mul, mul_comm (2 : ℝ)]
    exact mul_le_mul (hrho n) h3 (norm_nonneg _) (pow_nonneg hk0 _)
  have hcauchy : CauchySeq a := cauchySeq_of_le_geometric k 2 hk1 hdist
  obtain ⟨z, hz⟩ := cauchySeq_tendsto_of_complete hcauchy
  have hzr : ‖z‖ ≤ r := le_of_tendsto hz.norm (Eventually.of_forall har)
  have hz1 : ‖z‖ < 1 := lt_of_le_of_lt hzr hr1
  refine ⟨z, hz1, ?_⟩
  have hcont : ContinuousAt g z :=
    continuousAt_const.mul (hf.continuousOn.continuousAt
      (isOpen_ball.mem_nhds (mem_ball_zero_iff.mpr hz1)))
  have h1 : Tendsto (fun n => a (n + 1)) atTop (𝓝 (g z)) := by
    simp only [hsucc]
    exact hcont.tendsto.comp hz
  exact tendsto_nhds_unique h1 (hz.comp (tendsto_add_atTop_nat 1))

/-- Cayley transform sending the boundary point `w` to infinity. -/
noncomputable def cay (w z : ℂ) : ℂ := (w + z) / (w - z)

lemma sub_ne {w z : ℂ} (hw : ‖w‖ = 1) (hz : ‖z‖ < 1) : w - z ≠ 0 := by
  intro h
  rw [sub_eq_zero] at h
  rw [h] at hw
  exact hz.ne hw

lemma cay_re {w z : ℂ} (hw : ‖w‖ = 1) :
    (cay w z).re = (1 - normSq z) / normSq (w - z) := by
  have h1 : normSq w = 1 := by rw [normSq_eq_norm_sq, hw, one_pow]
  rw [cay, Complex.div_re, ← add_div]
  congr 1
  rw [← h1]
  simp only [normSq_apply, Complex.add_re, Complex.add_im, Complex.sub_re, Complex.sub_im]
  ring

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  have hlt : ∀ z : ℂ, ‖z‖ < 1 → ‖f z‖ < 1 := fun z hz =>
    mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr hz))
  have hcontf : ∀ z : ℂ, ‖z‖ < 1 → ContinuousAt f z := fun z hz =>
    hf.continuousOn.continuousAt (isOpen_ball.mem_nhds (mem_ball_zero_iff.mpr hz))
  -- approximate fixed points
  set r : ℕ → ℝ := fun n => 1 - 1 / ((n : ℝ) + 1) with hr
  have hr0 : ∀ n, 0 ≤ r n := by
    intro n
    have h1 : 1 / ((n : ℝ) + 1) ≤ 1 := by
      rw [div_le_one (by positivity)]
      exact le_add_of_nonneg_left (Nat.cast_nonneg n)
    exact sub_nonneg.mpr h1
  have hr1 : ∀ n, r n < 1 := by
    intro n
    have : 0 < 1 / ((n : ℝ) + 1) := by positivity
    exact sub_lt_self 1 this
  have hrlim : Tendsto r atTop (𝓝 1) := by
    have h := (tendsto_one_div_add_atTop_nhds_zero_nat (𝕜 := ℝ)).const_sub 1
    rwa [sub_zero] at h
  choose z hz1 hzfix using fun n => exists_fixed hf hm (hr0 n) (hr1 n)
  obtain ⟨w, hw, θ, hθ, hzw⟩ := (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq
    (x := z) (fun n => mem_closedBall_zero_iff.mpr (hz1 n).le)
  have hrc : Tendsto (fun n => ((r (θ n) : ℝ) : ℂ)) atTop (𝓝 1) := by
    have := (Complex.continuous_ofReal.tendsto 1).comp (hrlim.comp hθ.tendsto_atTop)
    simpa [Function.comp_def] using this
  have hw1 : ‖w‖ = 1 := by
    refine le_antisymm (mem_closedBall_zero_iff.mp hw) ?_
    by_contra h
    push Not at h
    have h1 : Tendsto (fun n => ((r (θ n) : ℝ) : ℂ) * f (z (θ n))) atTop (𝓝 (1 * f w)) :=
      hrc.mul ((hcontf w h).tendsto.comp hzw)
    rw [one_mul] at h1
    have h2 : Tendsto (fun n => ((r (θ n) : ℝ) : ℂ) * f (z (θ n))) atTop (𝓝 w) := by
      simp only [hzfix]
      exact hzw
    exact hfix w (mem_ball_zero_iff.mpr h) (tendsto_nhds_unique h1 h2)
  -- Wolff's lemma
  have wolff : ∀ a : ℂ, ‖a‖ < 1 → (cay w a).re ≤ (cay w (f a)).re := by
    intro a ha
    have hfa := hlt a ha
    have step : ∀ n, (1 - normSq a) * normSq (1 - conj (z n) * ((r n : ℂ) * f a))
        ≤ (1 - normSq ((r n : ℂ) * f a)) * normSq (1 - conj (z n) * a) := by
      intro n
      set g : ℂ → ℂ := fun x => r n * f x with hg
      have hrn : ‖(r n : ℂ)‖ = r n := by rw [Complex.norm_real, Real.norm_of_nonneg (hr0 n)]
      have hgd : DifferentiableOn ℂ g (ball 0 1) := hf.const_mul _
      have hgm : MapsTo g (ball 0 1) (ball 0 1) := by
        intro x hx
        rw [mem_ball_zero_iff]
        simp only [hg, norm_mul, hrn]
        exact mul_lt_one_of_nonneg_of_lt_one_left (hr0 n) (hr1 n)
          (hlt x (mem_ball_zero_iff.mp hx)).le
      have hga : ‖g a‖ < 1 := mem_ball_zero_iff.mp (hgm (mem_ball_zero_iff.mpr ha))
      have hgz : g (z n) = z n := hzfix n
      have h1 := schwarz_pick hgd hgm ha (hz1 n)
      rw [hgz] at h1
      have h2 : normSq (mob (z n) (g a)) ≤ normSq (mob (z n) a) := by
        rw [normSq_eq_norm_sq, normSq_eq_norm_sq]
        exact pow_le_pow_left₀ (norm_nonneg _) h1 2
      have h3 := sub_le_sub_left h2 1
      rw [one_sub_mob (hz1 n) ha, one_sub_mob (hz1 n) hga,
        div_le_div_iff₀ (normSq_pos.mpr (mob_den_ne (hz1 n) ha))
          (normSq_pos.mpr (mob_den_ne (hz1 n) hga))] at h3
      have h4 : 0 < 1 - normSq (z n) := sub_pos.mpr (normSq_lt_one (hz1 n))
      refine le_of_mul_le_mul_left ?_ h4
      simp only [hg] at h3
      linear_combination h3
    have hrfa : Tendsto (fun n => ((r (θ n) : ℝ) : ℂ) * f a) atTop (𝓝 (f a)) := by
      have := hrc.mul_const (f a)
      rwa [one_mul] at this
    have hconj : Tendsto (fun n => conj (z (θ n))) atTop (𝓝 (conj w)) :=
      (Complex.continuous_conj.tendsto w).comp hzw
    have hL : Tendsto (fun n => (1 - normSq a) *
        normSq (1 - conj (z (θ n)) * ((r (θ n) : ℂ) * f a))) atTop
        (𝓝 ((1 - normSq a) * normSq (1 - conj w * f a))) :=
      ((Complex.continuous_normSq.tendsto _).comp
        (tendsto_const_nhds.sub (hconj.mul hrfa))).const_mul _
    have hR : Tendsto (fun n => (1 - normSq ((r (θ n) : ℂ) * f a)) *
        normSq (1 - conj (z (θ n)) * a)) atTop
        (𝓝 ((1 - normSq (f a)) * normSq (1 - conj w * a))) :=
      (tendsto_const_nhds.sub ((Complex.continuous_normSq.tendsto _).comp hrfa)).mul
        ((Complex.continuous_normSq.tendsto _).comp
          (tendsto_const_nhds.sub (hconj.mul_const a)))
    have hlim := le_of_tendsto_of_tendsto' hL hR (fun n => step (θ n))
    have hnw : ∀ x : ℂ, normSq (1 - conj w * x) = normSq (w - x) := by
      intro x
      have h1 : normSq w = 1 := by rw [normSq_eq_norm_sq, hw1, one_pow]
      have h2 : conj w * w = 1 := by rw [← normSq_eq_conj_mul_self, h1, ofReal_one]
      have e : 1 - conj w * x = conj w * (w - x) := by rw [mul_sub, h2]
      rw [e, normSq_mul, normSq_conj, h1, one_mul]
    rw [hnw, hnw] at hlim
    rw [cay_re hw1, cay_re hw1, div_le_div_iff₀ (normSq_pos.mpr (sub_ne hw1 ha))
      (normSq_pos.mpr (sub_ne hw1 hfa))]
    exact hlim
  -- the orbit of `0` tends to the boundary
  set x : ℕ → ℂ := fun n => f^[n] 0 with hx
  have hxsucc : ∀ n, x (n + 1) = f (x n) := fun n => by
    simp only [hx, Function.iterate_succ_apply']
  have hx1 : ∀ n, ‖x n‖ < 1 := by
    intro n
    induction n with
    | zero => simp [hx]
    | succ n ih =>
      rw [hxsucc]
      exact hlt _ ih
  have hmono : Monotone (fun n => (cay w (x n)).re) := by
    refine monotone_nat_of_le_succ fun n => ?_
    rw [hxsucc]
    exact wolff _ (hx1 n)
  have hcayc : ∀ a : ℂ, ‖a‖ < 1 → ContinuousAt (cay w) a := by
    intro a ha
    exact (continuousAt_const.add continuousAt_id).div (continuousAt_const.sub continuousAt_id)
      (sub_ne hw1 ha)
  have hbdry : ∀ s < (1 : ℝ), ∀ᶠ n in atTop, s < ‖x n‖ := by
    intro s hs
    by_contra hcon
    rw [not_eventually] at hcon
    obtain ⟨ν, hν, hνs⟩ := extraction_of_frequently_atTop hcon
    obtain ⟨c, hc, μ, hμ, hxc⟩ := (isCompact_closedBall (0 : ℂ) s).tendsto_subseq
      (x := fun n => x (ν n)) (fun n => mem_closedBall_zero_iff.mpr (not_lt.mp (hνs n)))
    have hc1 : ‖c‖ < 1 := lt_of_le_of_lt (mem_closedBall_zero_iff.mp hc) hs
    set τ := fun n => ν (μ n) with hτ
    have hτt : Tendsto τ atTop atTop := (hν.comp hμ).tendsto_atTop
    have hxτ : Tendsto (fun n => x (τ n)) atTop (𝓝 c) := hxc
    have h1 : Tendsto (fun n => (cay w (x (τ n))).re) atTop (𝓝 (cay w c).re) :=
      (Complex.continuous_re.tendsto _).comp ((hcayc c hc1).tendsto.comp hxτ)
    have hfull : Tendsto (fun n => (cay w (x n)).re) atTop (𝓝 (cay w c).re) :=
      (tendsto_iff_tendsto_subseq_of_monotone hmono hτt).mpr h1
    have h2 : Tendsto (fun n => (cay w (x (τ n + 1))).re) atTop (𝓝 (cay w (f c)).re) := by
      simp only [hxsucc]
      exact (Complex.continuous_re.tendsto _).comp
        ((hcayc _ (hlt c hc1)).tendsto.comp ((hcontf c hc1).tendsto.comp hxτ))
    have h3 : (cay w (f c)).re = (cay w c).re :=
      tendsto_nhds_unique h2 (hfull.comp ((tendsto_add_atTop_nat 1).comp hτt))
    -- rigidity: `cay w ∘ f - cay w` is a purely imaginary constant
    set G : ℂ → ℂ := fun a => cay w (f a) - cay w a with hG
    have hcayd : DifferentiableOn ℂ (cay w) (ball 0 1) := by
      unfold cay
      refine DifferentiableOn.div (by fun_prop) (by fun_prop) fun a ha => ?_
      exact sub_ne hw1 (mem_ball_zero_iff.mp ha)
    have hGd : DifferentiableOn ℂ G (ball 0 1) := (hcayd.comp hf hm).sub hcayd
    set E : ℂ → ℂ := fun a => Complex.exp (-G a) with hE
    have hEd : DifferentiableOn ℂ E (ball 0 1) := hGd.neg.cexp
    have hcmem : c ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr hc1
    have hmax : IsMaxOn (norm ∘ E) (ball 0 1) c := by
      intro a ha
      show ‖E a‖ ≤ ‖E c‖
      simp only [hE, Complex.norm_exp, Complex.neg_re, hG, Complex.sub_re, h3, sub_self,
        neg_zero]
      rw [Real.exp_le_exp]
      exact neg_nonpos.mpr (sub_nonneg.mpr (wolff a (mem_ball_zero_iff.mp ha)))
    have hconst := Complex.eqOn_of_isPreconnected_of_isMaxOn_norm
      (convex_ball (0 : ℂ) 1).isPreconnected isOpen_ball hEd hcmem hmax
    have hderiv : ∀ a ∈ ball (0 : ℂ) 1, deriv G a = 0 := by
      intro a ha
      have hGa : DifferentiableAt ℂ G a := hGd.differentiableAt (isOpen_ball.mem_nhds ha)
      have h4 : HasDerivAt E (Complex.exp (-G a) * -deriv G a) a := hGa.hasDerivAt.neg.cexp
      have h5 : HasDerivAt E 0 a := by
        refine (hasDerivAt_const a (E c)).congr_of_eventuallyEq ?_
        filter_upwards [isOpen_ball.mem_nhds ha] with y hy
        exact hconst hy
      have h6 := h4.unique h5
      rcases mul_eq_zero.mp h6 with h | h
      · exact absurd h (Complex.exp_ne_zero _)
      · exact neg_eq_zero.mp h
    have h0mem : (0 : ℂ) ∈ ball (0 : ℂ) 1 := mem_ball_self one_pos
    have hGconst : ∀ a ∈ ball (0 : ℂ) 1, G a = G 0 := fun a ha =>
      isOpen_ball.is_const_of_deriv_eq_zero (convex_ball (0 : ℂ) 1).isPreconnected hGd
        (fun y hy => hderiv y hy) ha h0mem
    have hcay0 : cay w 0 = 1 := by
      have : w ≠ 0 := by
        intro h
        rw [h, norm_zero] at hw1
        exact zero_ne_one hw1
      simp [cay, this]
    have hG0 : G 0 ≠ 0 := by
      intro h
      have h4 : cay w (f 0) = cay w 0 := sub_eq_zero.mp h
      apply hfix 0 h0mem
      have h5 : ‖f 0‖ < 1 := hlt 0 (by simp)
      unfold cay at h4
      rw [div_eq_div_iff (sub_ne hw1 h5) (sub_ne hw1 (by simp))] at h4
      have h6 : (2 * w) * f 0 = 0 := by linear_combination h4
      have hw0 : w ≠ 0 := by
        intro h
        rw [h, norm_zero] at hw1
        exact zero_ne_one hw1
      exact (mul_eq_zero.mp h6).resolve_left (mul_ne_zero two_ne_zero hw0)
    have horbit : ∀ n : ℕ, cay w (x n) = 1 + n * G 0 := by
      intro n
      induction n with
      | zero => simp [hx, hcay0]
      | succ n ih =>
        have h4 := hGconst (x n) (mem_ball_zero_iff.mpr (hx1 n))
        have h5 : cay w (f (x n)) = cay w (x n) + G 0 := by
          rw [← h4]
          simp only [hG]
          ring
        rw [hxsucc, h5, ih]
        push_cast
        ring
    have h4 : Tendsto (fun n => ‖cay w (x (τ n))‖) atTop (𝓝 ‖cay w c‖) :=
      ((hcayc c hc1).tendsto.comp hxτ).norm
    have h5 : Tendsto (fun n : ℕ => ‖cay w (x n)‖) atTop atTop := by
      have h6 : Tendsto (fun n : ℕ => (n : ℝ) * ‖G 0‖ - 1) atTop atTop := by
        have := (tendsto_natCast_atTop_atTop (R := ℝ)).atTop_mul_const (norm_pos_iff.mpr hG0)
        simpa only [sub_eq_add_neg] using tendsto_atTop_add_const_right _ (-1 : ℝ) this
      refine tendsto_atTop_mono (fun n => ?_) h6
      rw [horbit]
      have h7 := norm_sub_norm_le ((n : ℂ) * G 0) (-1)
      rw [norm_neg, norm_one, norm_mul, Complex.norm_natCast, sub_neg_eq_add,
        add_comm ((n : ℂ) * G 0)] at h7
      exact h7
    exact not_tendsto_nhds_of_tendsto_atTop (h5.comp hτt) _ h4
  have hsq : Tendsto (fun n => 1 - normSq (x n)) atTop (𝓝 0) := by
    have h1 : Tendsto (fun n => ‖x n‖) atTop (𝓝 1) := by
      rw [tendsto_order]
      exact ⟨fun s hs => hbdry s hs, fun s hs => Eventually.of_forall
        fun n => (hx1 n).trans hs⟩
    have h2 := (h1.pow 2).const_sub 1
    simp only [one_pow, sub_self] at h2
    simpa only [normSq_eq_norm_sq] using h2
  -- the orbit of `0` tends to `w`
  have hxw : Tendsto x atTop (𝓝 w) := by
    have h1 : ∀ n, normSq (w - x n) ≤ 1 - normSq (x n) := by
      intro n
      have h2 := hmono (Nat.zero_le n)
      have h3 : (cay w (x 0)).re = 1 := by
        rw [cay_re hw1]
        have : normSq w = 1 := by rw [normSq_eq_norm_sq, hw1, one_pow]
        simp [hx, this]
      simp only [h3] at h2
      rwa [cay_re hw1, le_div_iff₀ (normSq_pos.mpr (sub_ne hw1 (hx1 n))), one_mul] at h2
    have h2 : Tendsto (fun n => normSq (w - x n)) atTop (𝓝 0) :=
      squeeze_zero (fun n => normSq_nonneg _) h1 hsq
    rw [tendsto_iff_norm_sub_tendsto_zero]
    have h3 := h2.sqrt
    rw [Real.sqrt_zero] at h3
    refine h3.congr fun n => ?_
    rw [← Complex.norm_def, norm_sub_rev]
  refine ⟨w, hw1, ?_⟩
  rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
  intro K hK hKc
  obtain ⟨s, hs1, hKs⟩ : ∃ s < (1 : ℝ), ∀ a ∈ K, ‖a‖ ≤ s := by
    rcases K.eq_empty_or_nonempty with h | h
    · exact ⟨0, one_pos, by simp [h]⟩
    · obtain ⟨a, ha, hmax⟩ := hKc.exists_isMaxOn h continuous_norm.continuousOn
      exact ⟨‖a‖, mem_ball_zero_iff.mp (hK ha), fun b hb => hmax hb⟩
  -- every orbit stays close to the orbit of `0`
  have hiter : ∀ n a, ‖a‖ < 1 → ‖f^[n] a‖ < 1 ∧ ‖mob (x n) (f^[n] a)‖ ≤ ‖a‖ := by
    intro n a ha
    induction n with
    | zero =>
      refine ⟨ha, ?_⟩
      simp [hx, mob]
    | succ n ih =>
      rw [Function.iterate_succ_apply']
      refine ⟨hlt _ ih.1, ?_⟩
      rw [hxsucc]
      exact le_trans (schwarz_pick hf hm ih.1 (hx1 n)) ih.2
  have hbound : ∀ n, ∀ a ∈ K, normSq (f^[n] a - x n) ≤ (1 - normSq (x n)) / (1 - s ^ 2) := by
    intro n a haK
    have ha : ‖a‖ < 1 := mem_ball_zero_iff.mp (hK haK)
    obtain ⟨hb, hρ⟩ := hiter n a ha
    set b := f^[n] a with hbdef
    have hs0 : 0 ≤ s := (norm_nonneg _).trans (hKs a haK)
    have hs2 : 0 < 1 - s ^ 2 := sub_pos.mpr (pow_lt_one₀ hs0 hs1 two_ne_zero)
    have hden := mob_den_ne (hx1 n) hb
    have hD : 0 < normSq (1 - conj (x n) * b) := normSq_pos.mpr hden
    have hρ2 : normSq (mob (x n) b) ≤ s ^ 2 := by
      rw [normSq_eq_norm_sq]
      exact pow_le_pow_left₀ (norm_nonneg _) (hρ.trans (hKs a haK)) 2
    have h1 : 1 - s ^ 2 ≤ (1 - normSq (x n)) * (1 - normSq b) / normSq (1 - conj (x n) * b) := by
      rw [← one_sub_mob (hx1 n) hb]
      linarith
    rw [le_div_iff₀ hD] at h1
    have h2 : normSq (b - x n) ≤ normSq (1 - conj (x n) * b) := by
      have h3 := mob_identity (x n) b
      have h4 := normSq_lt_one (hx1 n)
      have h5 := normSq_lt_one hb
      have h6 : 0 ≤ (1 - normSq (x n)) * (1 - normSq b) :=
        mul_nonneg (by linarith) (by linarith)
      rw [show b - x n = -(x n - b) by ring, normSq_neg]
      linarith
    rw [le_div_iff₀ hs2]
    have h3 : (1 - normSq (x n)) * (1 - normSq b) ≤ 1 - normSq (x n) :=
      mul_le_of_le_one_right (sub_nonneg.mpr (normSq_lt_one (hx1 n)).le)
        (sub_le_self 1 (normSq_nonneg _))
    calc normSq (b - x n) * (1 - s ^ 2)
        ≤ normSq (1 - conj (x n) * b) * (1 - s ^ 2) := mul_le_mul_of_nonneg_right h2 hs2.le
      _ = (1 - s ^ 2) * normSq (1 - conj (x n) * b) := mul_comm _ _
      _ ≤ _ := h1.trans h3
  rw [Metric.tendstoUniformlyOn_iff]
  intro ε hε
  have h1 : ∀ᶠ n in atTop, (1 - normSq (x n)) / (1 - s ^ 2) < (ε / 2) ^ 2 := by
    have h2 := hsq.div_const (1 - s ^ 2)
    rw [zero_div] at h2
    exact h2.eventually (gt_mem_nhds (by positivity))
  have h3 : ∀ᶠ n in atTop, dist (x n) w < ε / 2 :=
    Metric.tendsto_nhds.mp hxw _ (half_pos hε)
  filter_upwards [h1, h3] with n h1 h3 a ha
  have h4 : dist (f^[n] a) (x n) < ε / 2 := by
    rw [dist_eq_norm]
    have h5 := lt_of_le_of_lt (hbound n a ha) h1
    rw [normSq_eq_norm_sq] at h5
    exact lt_of_pow_lt_pow_left₀ 2 (half_pos hε).le h5
  calc dist w (f^[n] a) ≤ dist w (x n) + dist (x n) (f^[n] a) := dist_triangle _ _ _
    _ < ε / 2 + ε / 2 := add_lt_add (by rwa [dist_comm]) (by rwa [dist_comm])
    _ = ε := add_halves ε
