import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.Basic
import Mathlib.Analysis.SpecialFunctions.Pow.Real

open Complex Metric Set Filter Topology ComplexConjugate

namespace P7

noncomputable def mob (a z : ℂ) : ℂ := (z - a) / (1 - conj a * z)

lemma normsq_id (a z : ℂ) :
    ‖1 - conj a * z‖ ^ 2 - ‖z - a‖ ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) := by
  simp only [Complex.sq_norm, Complex.normSq_apply, Complex.sub_re, Complex.sub_im,
    Complex.one_re, Complex.one_im, Complex.mul_re, Complex.mul_im, Complex.conj_re,
    Complex.conj_im]
  ring

lemma denom_ne {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : 1 - conj a * z ≠ 0 := by
  intro h
  have : conj a * z = 1 := by linear_combination -h
  have h2 : ‖conj a * z‖ = 1 := by rw [this, norm_one]
  rw [norm_mul, Complex.norm_conj] at h2
  have : ‖a‖ * ‖z‖ < 1 := by
    calc ‖a‖ * ‖z‖ ≤ 1 * ‖z‖ := by gcongr
      _ < 1 := by simpa using hz
  linarith

lemma mob_norm_lt {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : ‖mob a z‖ < 1 := by
  unfold mob
  rw [norm_div, div_lt_one (norm_pos_iff.2 (denom_ne ha hz))]
  have h := normsq_id a z
  have hpos : 0 < (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) := by
    apply mul_pos
    · nlinarith [norm_nonneg a]
    · nlinarith [norm_nonneg z]
  have : ‖z - a‖ ^ 2 < ‖1 - conj a * z‖ ^ 2 := by linarith
  exact lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) this

lemma one_sub_mul_conj_ne {a : ℂ} (ha : ‖a‖ < 1) : (1 : ℂ) - conj a * a ≠ 0 := by
  have := denom_ne ha ha
  exact this

lemma mob_inv {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : mob (-a) (mob a z) = z := by
  have h1 := denom_ne ha hz
  have h2 := one_sub_mul_conj_ne ha
  unfold mob
  rw [map_neg, sub_neg_eq_add]
  have h3 : (1 : ℂ) - -conj a * ((z - a) / (1 - conj a * z)) = (1 - conj a * a) / (1 - conj a * z) := by
    field_simp
    ring
  rw [h3, div_add' _ _ _ h1, div_div_div_cancel_right₀ h1, div_eq_iff h2]
  ring

lemma mob_self (a : ℂ) : mob a a = 0 := by simp [mob]

lemma mob_neg_zero (a : ℂ) : mob (-a) 0 = a := by simp [mob]

lemma mob_diff {a : ℂ} (ha : ‖a‖ < 1) : DifferentiableOn ℂ (mob a) (ball 0 1) := by
  intro z hz
  apply DifferentiableAt.differentiableWithinAt
  unfold mob
  apply DifferentiableAt.div
  · exact differentiableAt_id.sub_const a
  · exact (differentiableAt_const _).sub ((differentiableAt_const _).mul differentiableAt_id)
  · exact denom_ne ha (mem_ball_zero_iff.1 hz)

lemma mob_eq_zero_iff {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : mob a z = 0 ↔ z = a := by
  unfold mob
  rw [div_eq_zero_iff, sub_eq_zero]
  constructor
  · rintro (h | h)
    · exact h
    · exact absurd h (denom_ne ha hz)
  · intro h; exact Or.inl h

lemma mapsTo_mob {a : ℂ} (ha : ‖a‖ < 1) : MapsTo (mob a) (ball 0 1) (ball 0 1) :=
  fun u hu => mem_ball_zero_iff.2 (mob_norm_lt ha (mem_ball_zero_iff.1 hu))

theorem schwarz_pick {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) {a z : ℂ} (ha : a ∈ ball (0 : ℂ) 1)
    (hz : z ∈ ball (0 : ℂ) 1) : ‖mob (f a) (f z)‖ ≤ ‖mob a z‖ := by
  have hfa : ‖f a‖ < 1 := mem_ball_zero_iff.1 (hm ha)
  have ha' : ‖a‖ < 1 := mem_ball_zero_iff.1 ha
  have hz' : ‖z‖ < 1 := mem_ball_zero_iff.1 hz
  have hna : ‖-a‖ < 1 := by rwa [norm_neg]
  let g : ℂ → ℂ := fun u => mob (f a) (f (mob (-a) u))
  have hgd : DifferentiableOn ℂ g (ball 0 1) :=
    (mob_diff hfa).comp (hf.comp (mob_diff hna) (mapsTo_mob hna)) (hm.comp (mapsTo_mob hna))
  have hgm : MapsTo g (ball 0 1) (closedBall 0 1) := fun u hu =>
    ball_subset_closedBall ((mapsTo_mob hfa).comp (hm.comp (mapsTo_mob hna)) hu)
  have hg0 : g 0 = 0 := by simp [g, mob_neg_zero, mob_self]
  have := Complex.norm_le_norm_of_mapsTo_ball hgd hgm hg0 (mob_norm_lt ha' hz')
  simpa [g, mob_inv ha' hz'] using this

lemma ineq_W (W : ℂ) (hW : ‖W‖ ≤ 1) (r : ℝ) (hr : 0 ≤ r) (hr1 : r ≤ 1) :
    (1 + r ^ 2) * ‖1 - W‖ ≤ 2 * ‖1 - ((r ^ 2 : ℝ) : ℂ) * W‖ := by
  have hs : W.re ^ 2 + W.im ^ 2 ≤ 1 := by
    have h1 : ‖W‖ ^ 2 ≤ 1 := by nlinarith [norm_nonneg W]
    rw [Complex.sq_norm, Complex.normSq_apply] at h1
    nlinarith
  have hx : -1 ≤ W.re := by nlinarith [sq_nonneg W.im, sq_nonneg (W.re + 1)]
  have ht : r ^ 2 ≤ 1 := by nlinarith
  have h : ((1 + r ^ 2) * ‖1 - W‖) ^ 2 ≤ (2 * ‖1 - ((r ^ 2 : ℝ) : ℂ) * W‖) ^ 2 := by
    rw [mul_pow, mul_pow, Complex.sq_norm, Complex.sq_norm, Complex.normSq_apply,
      Complex.normSq_apply]
    simp only [Complex.sub_re, Complex.sub_im, Complex.one_re, Complex.one_im, Complex.mul_re,
      Complex.mul_im, Complex.ofReal_re, Complex.ofReal_im]
    have key : 2 ^ 2 * ((1 - (r ^ 2 * W.re - 0 * W.im)) * (1 - (r ^ 2 * W.re - 0 * W.im)) +
        (0 - (r ^ 2 * W.im + 0 * W.re)) * (0 - (r ^ 2 * W.im + 0 * W.re))) -
        (1 + r ^ 2) ^ 2 * ((1 - W.re) * (1 - W.re) + (0 - W.im) * (0 - W.im)) =
        (1 - r ^ 2) * (2 * (1 - r ^ 2) * (W.re + 1) + (3 * r ^ 2 + 1) * (1 - (W.re ^ 2 + W.im ^ 2))) := by
      ring
    have hpos : 0 ≤ (1 - r ^ 2) * (2 * (1 - r ^ 2) * (W.re + 1) +
        (3 * r ^ 2 + 1) * (1 - (W.re ^ 2 + W.im ^ 2))) := by
      apply mul_nonneg (by linarith)
      have : 0 ≤ 2 * (1 - r ^ 2) * (W.re + 1) := by
        apply mul_nonneg (by linarith) (by linarith)
      have : 0 ≤ (3 * r ^ 2 + 1) * (1 - (W.re ^ 2 + W.im ^ 2)) := by
        apply mul_nonneg (by positivity) (by linarith)
      linarith
    linarith
  exact le_of_pow_le_pow_left₀ two_ne_zero (by positivity) h

lemma sub_eq_mob_mul {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    z - a = mob a z * (1 - conj a * z) := by
  unfold mob
  rw [div_mul_cancel₀ _ (denom_ne ha hz)]

lemma norm_one_sub_le {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : ‖1 - conj a * z‖ ≤ 2 := by
  calc ‖1 - conj a * z‖ ≤ ‖(1 : ℂ)‖ + ‖conj a * z‖ := norm_sub_le _ _
    _ = 1 + ‖a‖ * ‖z‖ := by rw [norm_one, norm_mul, Complex.norm_conj]
    _ ≤ 2 := by nlinarith [norm_nonneg a, norm_nonneg z]

lemma scale_contract {p q : ℂ} (hp : ‖p‖ < 1) (hq : ‖q‖ < 1) {r : ℝ} (hr : 0 < r) (hr1 : r < 1) :
    ‖mob ((r : ℂ) * q) ((r : ℂ) * p)‖ ≤ (2 * r / (1 + r ^ 2)) * ‖mob q p‖ := by
  have hrq : ‖(r : ℂ) * q‖ < 1 := by
    rw [norm_mul, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hr]
    nlinarith [norm_nonneg q]
  have hrp : ‖(r : ℂ) * p‖ < 1 := by
    rw [norm_mul, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hr]
    nlinarith [norm_nonneg p]
  have hd1 := denom_ne hq hp
  have hd2 := denom_ne hrq hrp
  unfold mob
  rw [norm_div, norm_div]
  have e1 : (r : ℂ) * p - (r : ℂ) * q = (r : ℂ) * (p - q) := by ring
  have e2 : (1 : ℂ) - conj ((r : ℂ) * q) * ((r : ℂ) * p) = 1 - ((r ^ 2 : ℝ) : ℂ) * (conj q * p) := by
    rw [map_mul, Complex.conj_ofReal]
    push_cast
    ring
  rw [e1, e2, norm_mul, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hr]
  rw [e2] at hd2
  have hW : ‖conj q * p‖ ≤ 1 := by
    rw [norm_mul, Complex.norm_conj]
    nlinarith [norm_nonneg p, norm_nonneg q]
  have hineq := ineq_W (conj q * p) hW r hr.le hr1.le
  have hn1 : 0 < ‖1 - conj q * p‖ := norm_pos_iff.2 hd1
  have hn2 : 0 < ‖1 - ((r ^ 2 : ℝ) : ℂ) * (conj q * p)‖ := norm_pos_iff.2 hd2
  rw [div_le_iff₀ hn2]
  rw [show 2 * r / (1 + r ^ 2) * (‖p - q‖ / ‖1 - conj q * p‖) * ‖1 - ((r ^ 2 : ℝ) : ℂ) * (conj q * p)‖
      = (2 * ‖1 - ((r ^ 2 : ℝ) : ℂ) * (conj q * p)‖) * (r * ‖p - q‖) / ((1 + r ^ 2) * ‖1 - conj q * p‖)
      by field_simp]
  rw [le_div_iff₀ (by positivity)]
  have : (1 + r ^ 2) * ‖1 - conj q * p‖ * (r * ‖p - q‖) ≤
      2 * ‖1 - ((r ^ 2 : ℝ) : ℂ) * (conj q * p)‖ * (r * ‖p - q‖) :=
    mul_le_mul_of_nonneg_right hineq (by positivity)
  linarith

theorem fixed_point_scaled {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (r : ℝ) (hr0 : 0 < r) (hr1 : r < 1) :
    ∃ z : ℂ, ‖z‖ < 1 ∧ (r : ℂ) * f z = z := by
  let g : ℂ → ℂ := fun z => (r : ℂ) * f z
  let u : ℕ → ℂ := fun n => g^[n] 0
  have hg_norm : ∀ x, ‖x‖ < 1 → ‖g x‖ < r := by
    intro x hx
    have := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 hx))
    simp only [g, norm_mul, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hr0]
    nlinarith
  have hu_succ : ∀ n, u (n + 1) = g (u n) := fun n => Function.iterate_succ_apply' g n 0
  have hu_mem : ∀ n, ‖u n‖ < 1 := by
    intro n
    induction n with
    | zero => simp [u]
    | succ n ih => rw [hu_succ]; linarith [hg_norm _ ih]
  have hu_r : ∀ n, ‖u (n + 1)‖ ≤ r := fun n => by rw [hu_succ]; exact (hg_norm _ (hu_mem n)).le
  set c : ℝ := 2 * r / (1 + r ^ 2) with hc
  have hc1 : c < 1 := by
    rw [hc, div_lt_one (by positivity)]
    nlinarith [sq_nonneg (1 - r)]
  have hc0 : 0 ≤ c := by positivity
  have hcontr : ∀ x y, ‖x‖ < 1 → ‖y‖ < 1 → ‖mob (g y) (g x)‖ ≤ c * ‖mob y x‖ := by
    intro x y hx hy
    have hfx := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 hx))
    have hfy := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 hy))
    calc ‖mob (g y) (g x)‖ ≤ c * ‖mob (f y) (f x)‖ := scale_contract hfx hfy hr0 hr1
      _ ≤ c * ‖mob y x‖ := by
        gcongr
        exact schwarz_pick hf hm (mem_ball_zero_iff.2 hy) (mem_ball_zero_iff.2 hx)
  have hρ : ∀ n, ‖mob (u n) (u (n + 1))‖ ≤ c ^ n * ‖mob (u 0) (u 1)‖ := by
    intro n
    induction n with
    | zero => simp
    | succ n ih =>
      have e1 := hu_succ n
      have e2 := hu_succ (n + 1)
      calc ‖mob (u (n + 1)) (u (n + 1 + 1))‖ = ‖mob (g (u n)) (g (u (n + 1)))‖ := by
            rw [← e1, ← e2]
        _ ≤ c * ‖mob (u n) (u (n + 1))‖ :=
            hcontr _ _ (hu_mem _) (hu_mem _)
        _ ≤ c * (c ^ n * ‖mob (u 0) (u 1)‖) := by gcongr
        _ = c ^ (n + 1) * ‖mob (u 0) (u 1)‖ := by ring
  have hdist : ∀ n, dist (u n) (u (n + 1)) ≤ (2 * ‖mob (u 0) (u 1)‖) * c ^ n := by
    intro n
    rw [dist_comm, dist_eq_norm, sub_eq_mob_mul (hu_mem n) (hu_mem (n + 1)), norm_mul]
    have h1 := norm_one_sub_le (hu_mem n) (hu_mem (n + 1))
    have h2 := hρ n
    calc ‖mob (u n) (u (n + 1))‖ * ‖1 - conj (u n) * u (n + 1)‖
        ≤ (c ^ n * ‖mob (u 0) (u 1)‖) * 2 := by
          apply mul_le_mul h2 h1 (norm_nonneg _) (by positivity)
      _ = (2 * ‖mob (u 0) (u 1)‖) * c ^ n := by ring
  have hcauchy : CauchySeq u := cauchySeq_of_le_geometric c _ hc1 hdist
  obtain ⟨z, hz⟩ := cauchySeq_tendsto_of_complete hcauchy
  have hzr : ‖z‖ ≤ r := by
    have h1 : Tendsto (fun n => ‖u (n + 1)‖) atTop (𝓝 ‖z‖) :=
      (continuous_norm.tendsto z).comp (hz.comp (tendsto_add_atTop_nat 1))
    exact le_of_tendsto h1 (Eventually.of_forall hu_r)
  have hz1 : ‖z‖ < 1 := lt_of_le_of_lt hzr hr1
  refine ⟨z, hz1, ?_⟩
  have hgc : ContinuousAt g z := by
    apply ContinuousAt.mul continuousAt_const
    exact (hf.differentiableAt (isOpen_ball.mem_nhds (mem_ball_zero_iff.2 hz1))).continuousAt
  have h1 : Tendsto (fun n => g (u n)) atTop (𝓝 (g z)) := hgc.tendsto.comp hz
  have h2 : Tendsto (fun n => g (u n)) atTop (𝓝 z) := by
    have := hz.comp (tendsto_add_atTop_nat 1)
    refine this.congr ?_
    intro n
    simp only [Function.comp]
    exact hu_succ n
  exact tendsto_nhds_unique h1 h2

lemma horo_ineq {a u z : ℂ} (ha : ‖a‖ < 1) (hu : ‖u‖ < 1) (hz : ‖z‖ < 1)
    (h : ‖mob a u‖ ≤ ‖mob a z‖) :
    ‖1 - conj a * u‖ ^ 2 * (1 - ‖z‖ ^ 2) ≤ ‖1 - conj a * z‖ ^ 2 * (1 - ‖u‖ ^ 2) := by
  have hA := norm_pos_iff.2 (denom_ne ha hu)
  have hB := norm_pos_iff.2 (denom_ne ha hz)
  unfold mob at h
  rw [norm_div, norm_div, div_le_div_iff₀ hA hB] at h
  have h2 : (‖u - a‖ * ‖1 - conj a * z‖) ^ 2 ≤ (‖z - a‖ * ‖1 - conj a * u‖) ^ 2 :=
    pow_le_pow_left₀ (by positivity) h 2
  have e1 := normsq_id a u
  have e2 := normsq_id a z
  have hP : 0 < 1 - ‖a‖ ^ 2 := by nlinarith [norm_nonneg a]
  rw [mul_pow, mul_pow] at h2
  have h3 : (1 - ‖a‖ ^ 2) * (‖1 - conj a * u‖ ^ 2 * (1 - ‖z‖ ^ 2)) ≤
      (1 - ‖a‖ ^ 2) * (‖1 - conj a * z‖ ^ 2 * (1 - ‖u‖ ^ 2)) := by
    nlinarith
  exact le_of_mul_le_mul_left h3 hP

lemma norm_one_sub_conj_mul {w : ℂ} (hw : ‖w‖ = 1) (u : ℂ) : ‖1 - conj w * u‖ = ‖w - u‖ := by
  have h1 : conj w * w = 1 := by
    rw [mul_comm, Complex.mul_conj, Complex.normSq_eq_norm_sq, hw]
    simp
  calc ‖1 - conj w * u‖ = ‖conj w * (w - u)‖ := by rw [mul_sub, h1]
    _ = ‖w - u‖ := by rw [norm_mul, Complex.norm_conj, hw, one_mul]

theorem wolff {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z : ℂ, ‖z‖ < 1 →
      ‖w - f z‖ ^ 2 * (1 - ‖z‖ ^ 2) ≤ ‖w - z‖ ^ 2 * (1 - ‖f z‖ ^ 2) := by
  let r : ℕ → ℝ := fun k => 1 - 1 / ((k : ℝ) + 2)
  have hr0 : ∀ k, 0 < r k := by
    intro k
    have : 1 / ((k : ℝ) + 2) < 1 := by
      rw [div_lt_one (by positivity)]
      linarith [(Nat.cast_nonneg k : (0 : ℝ) ≤ k)]
    simp only [r]
    linarith
  have hr1 : ∀ k, r k < 1 := by
    intro k
    have : 0 < 1 / ((k : ℝ) + 2) := by positivity
    simp only [r]
    linarith
  have hrt : Tendsto r atTop (𝓝 1) := by
    have h : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 2)) atTop (𝓝 0) :=
      Tendsto.div_atTop tendsto_const_nhds
        (tendsto_atTop_add_const_right _ 2 tendsto_natCast_atTop_atTop)
    have := (tendsto_const_nhds (x := (1 : ℝ))).sub h
    simpa [r] using this
  have hfp : ∀ k, ∃ z : ℂ, ‖z‖ < 1 ∧ (r k : ℂ) * f z = z :=
    fun k => fixed_point_scaled hf hm (r k) (hr0 k) (hr1 k)
  choose zk hzk1 hzk2 using hfp
  have hineq : ∀ k, ∀ z : ℂ, ‖z‖ < 1 →
      ‖1 - conj (zk k) * ((r k : ℂ) * f z)‖ ^ 2 * (1 - ‖z‖ ^ 2) ≤
        ‖1 - conj (zk k) * z‖ ^ 2 * (1 - ‖(r k : ℂ) * f z‖ ^ 2) := by
    intro k z hz
    let fk : ℂ → ℂ := fun x => (r k : ℂ) * f x
    have hfk : DifferentiableOn ℂ fk (ball 0 1) := hf.const_mul _
    have hfk_norm : ∀ x, ‖x‖ < 1 → ‖fk x‖ < 1 := by
      intro x hx
      have := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 hx))
      simp only [fk, norm_mul, Complex.norm_real, Real.norm_eq_abs, abs_of_pos (hr0 k)]
      nlinarith [hr1 k, norm_nonneg (f x)]
    have hmk : MapsTo fk (ball 0 1) (ball 0 1) :=
      fun x hx => mem_ball_zero_iff.2 (hfk_norm x (mem_ball_zero_iff.1 hx))
    have hsp := schwarz_pick hfk hmk (mem_ball_zero_iff.2 (hzk1 k)) (mem_ball_zero_iff.2 hz)
    have hfix_k : fk (zk k) = zk k := hzk2 k
    rw [hfix_k] at hsp
    exact horo_ineq (hzk1 k) (hfk_norm z hz) hz hsp
  have hmemK : ∀ k, zk k ∈ closedBall (0 : ℂ) 1 :=
    fun k => mem_closedBall_zero_iff.2 (hzk1 k).le
  obtain ⟨w, hwK, φ, hφ, hlim⟩ := (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq hmemK
  have hw1 : ‖w‖ ≤ 1 := mem_closedBall_zero_iff.1 hwK
  have hrφ : Tendsto (fun k => ((r (φ k) : ℝ) : ℂ)) atTop (𝓝 (1 : ℂ)) := by
    have := (Complex.continuous_ofReal.tendsto 1).comp (hrt.comp hφ.tendsto_atTop)
    rw [Complex.ofReal_one] at this
    exact this
  have hweq : ‖w‖ = 1 := by
    by_contra hne
    have hwlt : ‖w‖ < 1 := lt_of_le_of_ne hw1 hne
    have hfc : ContinuousAt f w :=
      (hf.differentiableAt (isOpen_ball.mem_nhds (mem_ball_zero_iff.2 hwlt))).continuousAt
    have h1 : Tendsto (fun k => (r (φ k) : ℂ) * f (zk (φ k))) atTop (𝓝 (1 * f w)) :=
      hrφ.mul (hfc.tendsto.comp hlim)
    have h2 : Tendsto (fun k => (r (φ k) : ℂ) * f (zk (φ k))) atTop (𝓝 w) := by
      refine hlim.congr ?_
      intro k
      exact (hzk2 (φ k)).symm
    have := tendsto_nhds_unique h1 h2
    rw [one_mul] at this
    exact hfix w (mem_ball_zero_iff.2 hwlt) this
  refine ⟨w, hweq, fun z hz => ?_⟩
  have hconj : Tendsto (fun k => conj (zk (φ k))) atTop (𝓝 (conj w)) :=
    (Complex.continuous_conj.tendsto w).comp hlim
  have hL : Tendsto (fun k => ‖1 - conj (zk (φ k)) * ((r (φ k) : ℂ) * f z)‖ ^ 2 * (1 - ‖z‖ ^ 2))
      atTop (𝓝 (‖1 - conj w * (1 * f z)‖ ^ 2 * (1 - ‖z‖ ^ 2))) := by
    apply Tendsto.mul_const
    apply Tendsto.pow
    apply Tendsto.norm
    apply Tendsto.const_sub
    exact hconj.mul (hrφ.mul_const (f z))
  have hR : Tendsto (fun k => ‖1 - conj (zk (φ k)) * z‖ ^ 2 * (1 - ‖(r (φ k) : ℂ) * f z‖ ^ 2))
      atTop (𝓝 (‖1 - conj w * z‖ ^ 2 * (1 - ‖1 * f z‖ ^ 2))) := by
    apply Tendsto.mul
    · apply Tendsto.pow
      apply Tendsto.norm
      apply Tendsto.const_sub
      exact hconj.mul_const z
    · apply Tendsto.const_sub
      apply Tendsto.pow
      apply Tendsto.norm
      exact hrφ.mul_const (f z)
  have := le_of_tendsto_of_tendsto' hL hR (fun k => hineq (φ k) z hz)
  rw [one_mul, norm_one_sub_conj_mul hweq, norm_one_sub_conj_mul hweq] at this
  exact this



noncomputable def AB (α β : ℂ) : ℕ → ℂ × ℂ
  | 0 => (1, 0)
  | n + 1 => (α * (AB α β n).1 + β * conj (AB α β n).2, α * (AB α β n).2 + β * conj (AB α β n).1)

lemma det_mul_id (α β a b : ℂ) :
    ‖α * a + β * conj b‖ ^ 2 - ‖α * b + β * conj a‖ ^ 2 =
      (‖α‖ ^ 2 - ‖β‖ ^ 2) * (‖a‖ ^ 2 - ‖b‖ ^ 2) := by
  simp only [Complex.sq_norm, Complex.normSq_apply, Complex.add_re, Complex.add_im,
    Complex.mul_re, Complex.mul_im, Complex.conj_re, Complex.conj_im]
  ring

lemma AB_det {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1) (n : ℕ) :
    ‖(AB α β n).1‖ ^ 2 - ‖(AB α β n).2‖ ^ 2 = 1 := by
  induction n with
  | zero => simp [AB]
  | succ n ih =>
    show ‖α * (AB α β n).1 + β * conj (AB α β n).2‖ ^ 2 -
      ‖α * (AB α β n).2 + β * conj (AB α β n).1‖ ^ 2 = 1
    rw [det_mul_id, hdet, ih, one_mul]

lemma AB_rec {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1) (n : ℕ) :
    (AB α β (n + 2)).1 = (2 * α.re : ℂ) * (AB α β (n + 1)).1 - (AB α β n).1 := by
  have e1 : (AB α β (n + 1)).1 = α * (AB α β n).1 + β * conj (AB α β n).2 := rfl
  have e2 : (AB α β (n + 2)).1 = α * (AB α β (n + 1)).1 + β * conj (AB α β (n + 1)).2 := rfl
  have e3 : (AB α β (n + 1)).2 = α * (AB α β n).2 + β * conj (AB α β n).1 := rfl
  have e4 : conj (AB α β (n + 1)).2 = conj α * conj (AB α β n).2 + conj β * (AB α β n).1 := by
    rw [e3, map_add, map_mul, map_mul, Complex.conj_conj]
  have hd : α * conj α - β * conj β = 1 := by
    rw [Complex.mul_conj, Complex.mul_conj, Complex.normSq_eq_norm_sq, Complex.normSq_eq_norm_sq]
    exact_mod_cast hdet
  have hre : (2 * α.re : ℂ) = α + conj α := by
    rw [Complex.add_conj]
    push_cast
    ring
  rw [hre, e2, e4]
  linear_combination (-(conj α)) * e1 - (AB α β n).1 * hd

lemma lin_growth (v : ℕ → ℝ) (τ c : ℝ) (hτ : 1 ≤ τ) (hrec : ∀ n, v (n + 2) = 2 * τ * v (n + 1) - v n)
    (h0 : 0 ≤ v 0) (h1 : c ≤ v 1 - v 0) (hc : 0 ≤ c) : ∀ n, v 0 + n * c ≤ v n := by
  have key : ∀ n, 0 ≤ v n ∧ c ≤ v (n + 1) - v n ∧ v 0 + n * c ≤ v n := by
    intro n
    induction n with
    | zero => exact ⟨h0, h1, by simp⟩
    | succ n ih =>
      obtain ⟨ha, hb, hc'⟩ := ih
      have hv1 : 0 ≤ v (n + 1) := by linarith
      refine ⟨hv1, ?_, ?_⟩
      · rw [hrec n]
        nlinarith
      · push_cast
        linarith
  exact fun n => (key n).2.2

lemma AB_fst_ge {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1) (n : ℕ) : 1 ≤ ‖(AB α β n).1‖ := by
  have h := AB_det hdet n
  have : 1 ≤ ‖(AB α β n).1‖ ^ 2 := by nlinarith [sq_nonneg ‖(AB α β n).2‖]
  nlinarith [norm_nonneg (AB α β n).1]

lemma iter_formula {f : ℂ → ℂ} {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1)
    (hform : ∀ z : ℂ, ‖z‖ < 1 → f z = (α * z + β) / (conj β * z + conj α)) (n : ℕ) :
    f^[n] 0 = (AB α β n).2 / conj (AB α β n).1 := by
  induction n with
  | zero => simp [AB]
  | succ n ih =>
    rw [Function.iterate_succ_apply', ih]
    set a := (AB α β n).1
    set b := (AB α β n).2
    have ha1 := AB_fst_ge hdet n
    have hdn := AB_det hdet n
    have hca : conj a ≠ 0 := by
      intro h
      have : ‖conj a‖ = 0 := by rw [h, norm_zero]
      rw [Complex.norm_conj] at this
      linarith
    have hnorm : ‖b / conj a‖ < 1 := by
      rw [norm_div, Complex.norm_conj, div_lt_one (by linarith)]
      have : ‖b‖ ^ 2 < ‖a‖ ^ 2 := by linarith
      exact lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) this
    rw [hform _ hnorm]
    have ha1' := AB_fst_ge hdet (n + 1)
    have hc1 : conj (AB α β (n + 1)).1 ≠ 0 := by
      intro h
      have : ‖conj (AB α β (n + 1)).1‖ = 0 := by rw [h, norm_zero]
      rw [Complex.norm_conj] at this
      linarith
    have e1 : (AB α β (n + 1)).1 = α * a + β * conj b := rfl
    have e2 : (AB α β (n + 1)).2 = α * b + β * conj a := rfl
    have e3 : conj (AB α β (n + 1)).1 = conj α * conj a + conj β * b := by
      rw [e1, map_add, map_mul, map_mul, Complex.conj_conj]
    rw [e2]
    rw [e3] at hc1 ⊢
    have hden : conj β * (b / conj a) + conj α = (conj α * conj a + conj β * b) / conj a := by
      field_simp
      ring
    have hnum : α * (b / conj a) + β = (α * b + β * conj a) / conj a := by
      field_simp
    rw [hden, hnum, div_div_div_cancel_right₀ hca]

lemma iter_norm_sq {f : ℂ → ℂ} {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1)
    (hform : ∀ z : ℂ, ‖z‖ < 1 → f z = (α * z + β) / (conj β * z + conj α)) (n : ℕ) :
    ‖f^[n] 0‖ ^ 2 = 1 - 1 / ‖(AB α β n).1‖ ^ 2 := by
  rw [iter_formula hdet hform n, norm_div, Complex.norm_conj, div_pow]
  have h := AB_det hdet n
  have ha := AB_fst_ge hdet n
  have : 0 < ‖(AB α β n).1‖ ^ 2 := by positivity
  field_simp
  linarith

lemma exists_fixed {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1) (hτ0 : 0 ≤ α.re) (hτ1 : α.re < 1) :
    ∃ z : ℂ, ‖z‖ < 1 ∧ α * z + β = z * (conj β * z + conj α) ∧ conj β * z + conj α ≠ 0 := by
  have hαn : ‖α‖ ^ 2 = α.re ^ 2 + α.im ^ 2 := by
    rw [Complex.sq_norm, Complex.normSq_apply]; ring
  by_cases hβ0 : β = 0
  · refine ⟨0, by simp, by simp [hβ0], ?_⟩
    simp only [mul_zero, zero_add]
    intro h
    have : ‖conj α‖ = 0 := by rw [h, norm_zero]
    rw [Complex.norm_conj] at this
    rw [hβ0, norm_zero] at hdet
    rw [this] at hdet
    norm_num at hdet
  set τ := α.re with hτ
  set σ := α.im with hσ
  set q := Real.sqrt (1 - τ ^ 2) with hqdef
  have hq2 : q ^ 2 = 1 - τ ^ 2 := Real.sq_sqrt (by nlinarith)
  have hqpos : 0 < q := Real.sqrt_pos.2 (by nlinarith)
  have hβpos : 0 < ‖β‖ := norm_pos_iff.2 hβ0
  have hβn : ‖β‖ ^ 2 = σ ^ 2 - q ^ 2 := by nlinarith
  have hσq : q ^ 2 < σ ^ 2 := by nlinarith
  obtain ⟨s, hs1, hs2, hs3⟩ : ∃ s : ℝ, s ^ 2 - 2 * σ * s + ‖β‖ ^ 2 = 0 ∧ s ^ 2 < ‖β‖ ^ 2 ∧ s ≠ σ := by
    rcases lt_or_ge 0 σ with hσ0 | hσ0
    · have hσq' : q < σ := by nlinarith
      refine ⟨σ - q, by nlinarith, by nlinarith, by linarith⟩
    · have hσq' : σ < -q := by nlinarith
      refine ⟨σ + q, by nlinarith, by nlinarith, by linarith⟩
  have hcb : conj β ≠ 0 := by rwa [map_ne_zero]
  set z : ℂ := I * s / conj β with hz
  have hcz : conj β * z = I * s := by rw [hz]; field_simp
  have hca : conj α = τ - σ * I := by
    apply Complex.ext <;> simp [hτ, hσ]
  have hαe : α = τ + σ * I := by
    apply Complex.ext <;> simp [hτ, hσ]
  refine ⟨z, ?_, ?_, ?_⟩
  · rw [hz, norm_div, Complex.norm_conj, norm_mul, Complex.norm_I, one_mul, Complex.norm_real,
      Real.norm_eq_abs, div_lt_one hβpos]
    have : |s| ^ 2 < ‖β‖ ^ 2 := by rw [sq_abs]; exact hs2
    exact lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) this
  · rw [hcz]
    have hbb : β * conj β = ((‖β‖ ^ 2 : ℝ) : ℂ) := by
      rw [Complex.mul_conj, Complex.normSq_eq_norm_sq]
    have hzc : z * conj β = I * s := by rw [mul_comm]; exact hcz
    have hs1' : ((s : ℂ)) ^ 2 - 2 * (σ : ℂ) * s + ((‖β‖ ^ 2 : ℝ) : ℂ) = 0 := by exact_mod_cast hs1
    -- multiply the goal by conj β
    apply mul_right_cancel₀ hcb
    have lhs : (α * z + β) * conj β = α * (I * s) + β * conj β := by
      rw [add_mul, mul_assoc, hzc]
    have rhs : z * (I * s + conj α) * conj β = (I * s) * (I * s + conj α) := by
      rw [← hzc]; ring
    rw [lhs, rhs, hca, hαe, hbb]
    linear_combination hs1' + ((2 * (σ : ℂ) * s - (s : ℂ) ^ 2)) * Complex.I_sq
  · rw [hcz, hca]
    intro h
    have := congrArg Complex.im h
    simp at this
    exact hs3 (by linarith)

lemma aut_escape_pos {f : ℂ → ℂ} {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1)
    (hform : ∀ z : ℂ, ‖z‖ < 1 → f z = (α * z + β) / (conj β * z + conj α))
    (hfix : ∀ z : ℂ, ‖z‖ < 1 → f z ≠ z) (h0 : 0 ≤ α.re) :
    Tendsto (fun n => ‖f^[n] 0‖) atTop (𝓝 1) := by
  have hτ1 : 1 ≤ α.re := by
    by_contra h
    push Not at h
    obtain ⟨z, hz, h1, h2⟩ := exists_fixed hdet h0 h
    apply hfix z hz
    rw [hform z hz, h1, mul_div_assoc, div_self h2, mul_one]
  set τ := α.re with hτ
  set σ := α.im with hσ
  let a : ℕ → ℂ := fun n => (AB α β n).1
  let x : ℕ → ℝ := fun n => (a n).re
  let y : ℕ → ℝ := fun n => (a n).im
  have hrec : ∀ n, a (n + 2) = (2 * τ : ℂ) * a (n + 1) - a n := fun n => AB_rec hdet n
  have hxrec : ∀ n, x (n + 2) = 2 * τ * x (n + 1) - x n := by
    intro n
    simp only [x, hrec n, Complex.sub_re, Complex.mul_re, Complex.ofReal_re, Complex.ofReal_im]
    norm_num
  have hyrec : ∀ n, y (n + 2) = 2 * τ * y (n + 1) - y n := by
    intro n
    simp only [y, hrec n, Complex.sub_im, Complex.mul_im, Complex.ofReal_re, Complex.ofReal_im]
    norm_num
  have ha0 : a 0 = 1 := rfl
  have ha1 : a 1 = α := by simp [a, AB]
  have hx0 : x 0 = 1 := by simp [x, ha0]
  have hx1 : x 1 = τ := by simp [x, ha1, hτ]
  have hy0 : y 0 = 0 := by simp [y, ha0]
  have hy1 : y 1 = σ := by simp [y, ha1, hσ]
  have hxg : ∀ n, x 0 + n * (τ - 1) ≤ x n :=
    lin_growth x τ (τ - 1) hτ1 hxrec (by rw [hx0]; norm_num) (by rw [hx0, hx1]) (by linarith)
  have hyg : ∀ n : ℕ, (n : ℝ) * |σ| ≤ |y n| := by
    intro n
    rcases le_or_gt 0 σ with hσ0 | hσ0
    · have := lin_growth y τ σ hτ1 hyrec (by rw [hy0]) (by rw [hy0, hy1]; simp) hσ0 n
      rw [hy0, zero_add] at this
      rw [abs_of_nonneg hσ0]
      exact this.trans (le_abs_self _)
    · have := lin_growth (fun n => -y n) τ (-σ) hτ1 (fun n => by show -y (n + 2) = 2 * τ * (-y (n + 1)) - (-y n); rw [hyrec n]; ring)
        (by simp [hy0]) (by simp [hy0, hy1]) (by linarith) n
      simp only [hy0, neg_zero, zero_add] at this
      rw [abs_of_neg hσ0]
      exact this.trans (neg_le_abs _)
  have hδ : 0 < max (τ - 1) |σ| := by
    by_contra hδ
    push Not at hδ
    have hτe : τ = 1 := by
      have := le_max_left (τ - 1) |σ|
      linarith
    have hσe : σ = 0 := by
      have := le_max_right (τ - 1) |σ|
      exact abs_eq_zero.1 (le_antisymm (by linarith) (abs_nonneg _))
    have hα1 : α = 1 := by
      apply Complex.ext
      · simp [← hτ, hτe]
      · simp [← hσ, hσe]
    have hβ0 : β = 0 := by
      rw [hα1, norm_one] at hdet
      have h2 : ‖β‖ ^ 2 = 0 := by linarith
      exact norm_eq_zero.1 ((pow_eq_zero_iff two_ne_zero).1 h2)
    apply hfix 0 (by simp)
    rw [hform 0 (by simp), hα1, hβ0]
    simp
  set δ := max (τ - 1) |σ| with hδdef
  have hnorm_ge : ∀ n : ℕ, (n : ℝ) * δ ≤ ‖a n‖ := by
    intro n
    rw [mul_max_of_nonneg _ _ (Nat.cast_nonneg n), max_le_iff]
    constructor
    · have h1 := hxg n
      have h2 : x n ≤ ‖a n‖ := (le_abs_self _).trans (Complex.abs_re_le_norm _)
      rw [hx0] at h1
      linarith
    · exact (hyg n).trans (Complex.abs_im_le_norm _)
  have hnorm_top : Tendsto (fun n => ‖a n‖) atTop atTop := by
    apply tendsto_atTop_mono hnorm_ge
    exact Tendsto.atTop_mul_const hδ tendsto_natCast_atTop_atTop
  have hinv : Tendsto (fun n => 1 / ‖a n‖ ^ 2) atTop (𝓝 0) := by
    have h2 : Tendsto (fun n => ‖a n‖ ^ 2) atTop atTop :=
      (tendsto_pow_atTop two_ne_zero).comp hnorm_top
    have h3 := h2.inv_tendsto_atTop
    refine h3.congr (fun n => ?_)
    simp [one_div]
  have hsq : ∀ n, ‖f^[n] 0‖ ^ 2 = 1 - 1 / ‖a n‖ ^ 2 := fun n => iter_norm_sq hdet hform n
  have hpos : ∀ n, 0 ≤ 1 / ‖a n‖ ^ 2 := fun n => by positivity
  have hup : ∀ n, ‖f^[n] 0‖ ≤ 1 := by
    intro n
    have h := hsq n
    have : ‖f^[n] 0‖ ^ 2 ≤ 1 := by linarith [hpos n]
    nlinarith [norm_nonneg (f^[n] 0)]
  have hlow : ∀ n, 1 - 1 / ‖a n‖ ^ 2 ≤ ‖f^[n] 0‖ := by
    intro n
    rw [← hsq n]
    have := hup n
    nlinarith [norm_nonneg (f^[n] 0)]
  have hlim : Tendsto (fun n => 1 - 1 / ‖a n‖ ^ 2) atTop (𝓝 1) := by
    simpa using (tendsto_const_nhds (x := (1 : ℝ))).sub hinv
  exact tendsto_of_tendsto_of_tendsto_of_le_of_le hlim tendsto_const_nhds hlow hup

theorem aut_escape {f : ℂ → ℂ} {α β : ℂ} (hdet : ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1)
    (hform : ∀ z : ℂ, ‖z‖ < 1 → f z = (α * z + β) / (conj β * z + conj α))
    (hfix : ∀ z : ℂ, ‖z‖ < 1 → f z ≠ z) :
    Tendsto (fun n => ‖f^[n] 0‖) atTop (𝓝 1) := by
  rcases le_or_gt 0 α.re with h | h
  · exact aut_escape_pos hdet hform hfix h
  · apply aut_escape_pos (α := -α) (β := -β) (by simpa using hdet) _ hfix (by simp; linarith)
    intro z hz
    rw [hform z hz, map_neg, map_neg, ← neg_div_neg_eq]
    congr 1 <;> ring

lemma diff_P {a lam c : ℂ} (hlam : ‖lam‖ = 1) :
    ‖lam - c * conj a‖ ^ 2 - ‖c - lam * a‖ ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖c‖ ^ 2) := by
  have h : lam.re ^ 2 + lam.im ^ 2 = 1 := by
    have := congrArg (· ^ 2) hlam
    simp only [one_pow, Complex.sq_norm, Complex.normSq_apply] at this
    linarith
  simp only [Complex.sq_norm, Complex.normSq_apply, Complex.sub_re, Complex.sub_im,
    Complex.mul_re, Complex.mul_im, Complex.conj_re, Complex.conj_im]
  linear_combination (1 - (a.re * a.re + a.im * a.im)) * h

theorem eq_case {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) {a : ℂ} (ha : ‖a‖ < 1) (hne : f a ≠ a)
    (heq : ‖mob (f a) (f (f a))‖ = ‖mob a (f a)‖) :
    ∃ α β : ℂ, ‖α‖ ^ 2 - ‖β‖ ^ 2 = 1 ∧
      ∀ z : ℂ, ‖z‖ < 1 → f z = (α * z + β) / (conj β * z + conj α) := by
  set c := f a with hc
  have hcn : ‖c‖ < 1 := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 ha))
  have hna : ‖-a‖ < 1 := by rwa [norm_neg]
  let g : ℂ → ℂ := fun u => mob c (f (mob (-a) u))
  have hgd : DifferentiableOn ℂ g (ball 0 1) :=
    (mob_diff hcn).comp (hf.comp (mob_diff hna) (mapsTo_mob hna)) (hm.comp (mapsTo_mob hna))
  have hg0 : g 0 = 0 := by simp [g, mob_neg_zero, mob_self, hc]
  have hgm : MapsTo g (ball 0 1) (closedBall (g 0) 1) := by
    rw [hg0]
    exact fun u hu =>
      ball_subset_closedBall ((mapsTo_mob hcn).comp (hm.comp (mapsTo_mob hna)) hu)
  set u0 := mob a c with hu0
  have hu0n : ‖u0‖ < 1 := mob_norm_lt ha hcn
  have hu0ne : u0 ≠ 0 := by
    rw [hu0, Ne, mob_eq_zero_iff ha hcn]
    exact hne
  have hgu0 : g u0 = mob c (f c) := by simp only [g, hu0, mob_inv ha hcn]
  have hslope : ‖dslope g 0 u0‖ = 1 / 1 := by
    rw [dslope_of_ne _ hu0ne, slope_def_module, hg0, sub_zero, sub_zero, norm_smul, norm_inv,
      hgu0, heq, inv_mul_cancel₀ (norm_ne_zero_iff.2 hu0ne)]
    norm_num
  obtain ⟨lam, hlam, hEq⟩ := Complex.affine_of_mapsTo_ball_of_exists_norm_dslope_eq_div' hgd hgm
    ⟨u0, mem_ball_zero_iff.2 hu0n, hslope⟩
  rw [div_one] at hlam
  have hgz : ∀ z : ℂ, ‖z‖ < 1 → mob c (f z) = lam * mob a z := by
    intro z hz
    have h1 := hEq (mem_ball_zero_iff.2 (mob_norm_lt ha hz))
    simp only [g, mob_inv ha hz, hg0, sub_zero, smul_eq_mul, zero_add] at h1
    rw [h1, mul_comm]
  obtain ⟨μ, hμ⟩ : ∃ μ : ℂ, μ ^ 2 = lam := ⟨_, Complex.cpow_nat_inv_pow lam two_ne_zero⟩
  have hμn : ‖μ‖ = 1 := by
    have : ‖μ‖ ^ 2 = 1 := by rw [← norm_pow, hμ, hlam]
    nlinarith [norm_nonneg μ]
  have hμ0 : μ ≠ 0 := by
    intro h; rw [h, norm_zero] at hμn; exact zero_ne_one hμn
  have hμc : μ * conj μ = 1 := by
    rw [Complex.mul_conj, Complex.normSq_eq_norm_sq, hμn]; simp
  have hlamc : conj lam = conj μ ^ 2 := by rw [← hμ, map_pow]
  set α' := conj μ * (lam - c * conj a) with hα'
  set β' := conj μ * (c - lam * a) with hβ'
  have hP : 0 < (1 - ‖a‖ ^ 2) * (1 - ‖c‖ ^ 2) := by
    apply mul_pos <;> nlinarith [norm_nonneg a, norm_nonneg c]
  have hdet' : ‖α'‖ ^ 2 - ‖β'‖ ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖c‖ ^ 2) := by
    rw [hα', hβ', norm_mul, norm_mul, Complex.norm_conj, hμn, one_mul, one_mul]
    exact diff_P hlam
  -- formula with α', β'
  have hform' : ∀ z : ℂ, ‖z‖ < 1 → f z = (α' * z + β') / (conj β' * z + conj α') := by
    intro z hz
    have hfz : ‖f z‖ < 1 := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 hz))
    have hv : ‖lam * mob a z‖ < 1 := by
      rw [norm_mul, hlam, one_mul]; exact mob_norm_lt ha hz
    have h1 : f z = mob (-c) (lam * mob a z) := by
      rw [← hgz z hz, mob_inv hcn hfz]
    have hd1 := denom_ne ha hz
    have hd1' : 1 - z * conj a ≠ 0 := by rwa [mul_comm]
    have hncn : ‖-c‖ < 1 := by rwa [norm_neg]
    have hd2 := denom_ne hncn hv
    set N := lam * (z - a) + c * (1 - conj a * z) with hN
    set Dn := (1 - conj a * z) + lam * conj c * (z - a) with hDn
    have hmobval : mob (-c) (lam * mob a z) = N / Dn := by
      unfold mob at hd2 ⊢
      rw [map_neg] at hd2 ⊢
      have e1 : lam * ((z - a) / (1 - conj a * z)) - -c = N / (1 - conj a * z) := by
        rw [hN]; field_simp; ring
      have e2 : 1 - -conj c * (lam * ((z - a) / (1 - conj a * z))) = Dn / (1 - conj a * z) := by
        rw [hDn]; field_simp; ring
      rw [e1, e2, div_div_div_cancel_right₀ hd1]
    have hDn0 : Dn ≠ 0 := by
      intro h0
      have e2 : 1 - -conj c * (lam * ((z - a) / (1 - conj a * z))) = Dn / (1 - conj a * z) := by
        rw [hDn]; field_simp; ring
      apply hd2
      unfold mob
      rw [map_neg, e2, h0, zero_div]
    have hnum : α' * z + β' = conj μ * N := by rw [hα', hβ', hN]; ring
    have hden : conj β' * z + conj α' = conj μ * Dn := by
      rw [hα', hβ', hDn]
      simp only [map_mul, map_sub, Complex.conj_conj]
      rw [← hμ, map_pow]
      linear_combination ((1 - conj a * z) * conj μ - conj c * (z - a) * μ) * hμc
    have hcμ : conj μ ≠ 0 := by rwa [map_ne_zero]
    rw [h1, hmobval, hnum, hden, mul_div_mul_left _ _ hcμ]
  -- normalize
  set s : ℝ := Real.sqrt ((1 - ‖a‖ ^ 2) * (1 - ‖c‖ ^ 2)) with hs
  have hs0 : 0 < s := Real.sqrt_pos.2 hP
  have hs2 : s ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖c‖ ^ 2) := Real.sq_sqrt hP.le
  have hsC : (s : ℂ) ≠ 0 := by exact_mod_cast hs0.ne'
  refine ⟨α' / s, β' / s, ?_, ?_⟩
  · rw [norm_div, norm_div, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hs0, div_pow, div_pow,
      ← sub_div, hdet', ← hs2, div_self (by positivity)]
  · intro z hz
    rw [hform' z hz, map_div₀, map_div₀, Complex.conj_ofReal]
    rw [show α' / ↑s * z + β' / ↑s = (α' * z + β') / s by ring,
      show conj β' / ↑s * z + conj α' / ↑s = (conj β' * z + conj α') / s by ring,
      div_div_div_cancel_right₀ hsC]

lemma iter_mem {f : ℂ → ℂ} (hm : MapsTo f (ball 0 1) (ball 0 1)) (n : ℕ) {z : ℂ}
    (hz : ‖z‖ < 1) : ‖f^[n] z‖ < 1 :=
  mem_ball_zero_iff.1 ((hm.iterate n) (mem_ball_zero_iff.2 hz))

lemma sp_iter {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (n : ℕ) {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    ‖mob (f^[n] a) (f^[n] z)‖ ≤ ‖mob a z‖ := by
  induction n with
  | zero => simp
  | succ n ih =>
    rw [Function.iterate_succ_apply', Function.iterate_succ_apply']
    exact (schwarz_pick hf hm (mem_ball_zero_iff.2 (iter_mem hm n ha))
      (mem_ball_zero_iff.2 (iter_mem hm n hz))).trans ih

lemma close_of_mob {u v : ℂ} (hu : ‖u‖ < 1) (hv : ‖v‖ < 1) {r : ℝ}
    (h : ‖mob v u‖ ≤ r) : ‖u - v‖ * (1 - r) ≤ r * (1 - ‖v‖ ^ 2) := by
  have hr0 : 0 ≤ r := (norm_nonneg _).trans h
  have e1 : u - v = mob v u * (1 - conj v * u) := sub_eq_mob_mul hv hu
  have e2 : (1 : ℂ) - conj v * u = (1 - conj v * v) + conj v * (v - u) := by ring
  have e3 : ‖(1 : ℂ) - conj v * v‖ = 1 - ‖v‖ ^ 2 := by
    rw [mul_comm, Complex.mul_conj, Complex.normSq_eq_norm_sq]
    rw [show (1 : ℂ) - ((‖v‖ ^ 2 : ℝ) : ℂ) = ((1 - ‖v‖ ^ 2 : ℝ) : ℂ) by push_cast; ring]
    rw [Complex.norm_real, Real.norm_eq_abs, abs_of_nonneg (by nlinarith [norm_nonneg v])]
  have h1 : ‖(1 : ℂ) - conj v * u‖ ≤ (1 - ‖v‖ ^ 2) + ‖u - v‖ := by
    rw [e2]
    calc ‖(1 - conj v * v) + conj v * (v - u)‖ ≤ ‖(1 : ℂ) - conj v * v‖ + ‖conj v * (v - u)‖ :=
          norm_add_le _ _
      _ = (1 - ‖v‖ ^ 2) + ‖v‖ * ‖u - v‖ := by
          rw [e3, norm_mul, Complex.norm_conj, norm_sub_rev]
      _ ≤ (1 - ‖v‖ ^ 2) + ‖u - v‖ := by
          have := norm_nonneg (u - v)
          nlinarith
  have h2 : ‖u - v‖ ≤ r * ((1 - ‖v‖ ^ 2) + ‖u - v‖) := by
    calc ‖u - v‖ = ‖mob v u‖ * ‖1 - conj v * u‖ := by rw [e1, norm_mul]
      _ ≤ r * ‖1 - conj v * u‖ := by gcongr
      _ ≤ r * ((1 - ‖v‖ ^ 2) + ‖u - v‖) := by gcongr
  nlinarith

lemma mob_tendsto {p q : ℂ} (hp : ‖p‖ < 1) (hq : ‖q‖ < 1) {u v : ℕ → ℂ}
    (hu : Tendsto u atTop (𝓝 p)) (hv : Tendsto v atTop (𝓝 q)) :
    Tendsto (fun k => mob (u k) (v k)) atTop (𝓝 (mob p q)) := by
  unfold mob
  exact Tendsto.div (hv.sub hu)
    (tendsto_const_nhds.sub (((Complex.continuous_conj.tendsto p).comp hu).mul hv))
    (denom_ne hp hq)

theorem orbit_escape {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    Tendsto (fun n => ‖f^[n] 0‖) atTop (𝓝 1) := by
  let z : ℕ → ℂ := fun n => f^[n] 0
  have hz : ∀ n, ‖z n‖ < 1 := fun n => iter_mem hm n (by simp)
  have hzs : ∀ n, z (n + 1) = f (z n) := fun n => Function.iterate_succ_apply' f n 0
  by_contra hnot
  have hfreq : ∃ ε > 0, ∃ᶠ n in atTop, ‖z n‖ ≤ 1 - ε := by
    rw [Metric.tendsto_atTop] at hnot
    push Not at hnot
    obtain ⟨ε, hε, h⟩ := hnot
    refine ⟨ε, hε, Filter.frequently_atTop.2 fun N => ?_⟩
    obtain ⟨n, hn, hd⟩ := h N
    refine ⟨n, hn, ?_⟩
    have h1 := hz n
    rw [Real.dist_eq, abs_sub_comm, abs_of_pos (by linarith)] at hd
    show ‖z n‖ ≤ 1 - ε
    linarith
  obtain ⟨ε, hε, hfr⟩ := hfreq
  obtain ⟨φ, hφ, hφP⟩ := Filter.extraction_of_frequently_atTop hfr
  have hK : ∀ k, z (φ k) ∈ closedBall (0 : ℂ) (1 - ε) :=
    fun k => mem_closedBall_zero_iff.2 (hφP k)
  obtain ⟨a, haK, ψ, hψ, hlim⟩ := (isCompact_closedBall (0 : ℂ) (1 - ε)).tendsto_subseq hK
  have ha : ‖a‖ < 1 := by
    have := mem_closedBall_zero_iff.1 haK
    linarith
  have hnk : StrictMono (φ ∘ ψ) := hφ.comp hψ
  have hfa : ‖f a‖ < 1 := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 ha))
  have hffa : ‖f (f a)‖ < 1 := mem_ball_zero_iff.1 (hm (mem_ball_zero_iff.2 hfa))
  have hfc : ∀ p : ℂ, ‖p‖ < 1 → ContinuousAt f p := fun p hp =>
    (hf.differentiableAt (isOpen_ball.mem_nhds (mem_ball_zero_iff.2 hp))).continuousAt
  let d : ℕ → ℝ := fun n => ‖mob (z n) (z (n + 1))‖
  have hd_anti : Antitone d := by
    apply antitone_nat_of_succ_le
    intro n
    show ‖mob (z (n + 1)) (z (n + 1 + 1))‖ ≤ ‖mob (z n) (z (n + 1))‖
    have e1 := hzs n
    have e2 := hzs (n + 1)
    rw [e2, e1]
    exact schwarz_pick hf hm (mem_ball_zero_iff.2 (hz n)) (mem_ball_zero_iff.2 (by rw [← e1]; exact hz (n + 1)))
  have hd_bdd : BddBelow (Set.range d) := ⟨0, by rintro _ ⟨n, rfl⟩; exact norm_nonneg _⟩
  have hd_lim : Tendsto d atTop (𝓝 (⨅ n, d n)) := tendsto_atTop_ciInf hd_anti hd_bdd
  have hz1 : Tendsto (fun k => z ((φ ∘ ψ) k)) atTop (𝓝 a) := hlim
  have hz2 : Tendsto (fun k => z ((φ ∘ ψ) k + 1)) atTop (𝓝 (f a)) := by
    have := (hfc a ha).tendsto.comp hz1
    refine this.congr (fun k => ?_)
    simp only [Function.comp]
    exact (hzs _).symm
  have hz3 : Tendsto (fun k => z ((φ ∘ ψ) k + 1 + 1)) atTop (𝓝 (f (f a))) := by
    have := (hfc (f a) hfa).tendsto.comp hz2
    refine this.congr (fun k => ?_)
    simp only [Function.comp]
    exact (hzs _).symm
  have L1 : Tendsto (fun k => d ((φ ∘ ψ) k)) atTop (𝓝 ‖mob a (f a)‖) :=
    (mob_tendsto ha hfa hz1 hz2).norm
  have L2 : Tendsto (fun k => d ((φ ∘ ψ) k + 1)) atTop (𝓝 ‖mob (f a) (f (f a))‖) :=
    (mob_tendsto hfa hffa hz2 hz3).norm
  have L1' : Tendsto (fun k => d ((φ ∘ ψ) k)) atTop (𝓝 (⨅ n, d n)) :=
    hd_lim.comp hnk.tendsto_atTop
  have L2' : Tendsto (fun k => d ((φ ∘ ψ) k + 1)) atTop (𝓝 (⨅ n, d n)) :=
    hd_lim.comp ((tendsto_add_atTop_nat 1).comp hnk.tendsto_atTop)
  have heq : ‖mob (f a) (f (f a))‖ = ‖mob a (f a)‖ :=
    (tendsto_nhds_unique L2 L2').trans (tendsto_nhds_unique L1 L1').symm
  have hne : f a ≠ a := hfix a (mem_ball_zero_iff.2 ha)
  obtain ⟨α, β, hdet, hform⟩ := eq_case hf hm ha hne heq
  exact hnot (aut_escape hdet hform (fun z hz => hfix z (mem_ball_zero_iff.2 hz)))

end P7

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  obtain ⟨w, hw1, hW⟩ := P7.wolff hf hm hfix
  have hesc := P7.orbit_escape hf hm hfix
  let z : ℕ → ℂ := fun n => f^[n] 0
  have hz : ∀ n, ‖z n‖ < 1 := fun n => P7.iter_mem hm n (by simp)
  have hzs : ∀ n, z (n + 1) = f (z n) := fun n => Function.iterate_succ_apply' f n 0
  have hH : ∀ n, ‖w - z n‖ ^ 2 ≤ 1 - ‖z n‖ ^ 2 := by
    intro n
    induction n with
    | zero => simp [z, hw1]
    | succ n ih =>
      have h := hW (z n) (hz n)
      rw [← hzs] at h
      have hpos : 0 < 1 - ‖z n‖ ^ 2 := by nlinarith [hz n, norm_nonneg (z n)]
      have hpos2 : 0 ≤ 1 - ‖z (n + 1)‖ ^ 2 := by nlinarith [hz (n + 1), norm_nonneg (z (n + 1))]
      have h2 : ‖w - z n‖ ^ 2 * (1 - ‖z (n + 1)‖ ^ 2) ≤
          (1 - ‖z n‖ ^ 2) * (1 - ‖z (n + 1)‖ ^ 2) := mul_le_mul_of_nonneg_right ih hpos2
      have h3 : ‖w - z (n + 1)‖ ^ 2 * (1 - ‖z n‖ ^ 2) ≤ (1 - ‖z (n + 1)‖ ^ 2) * (1 - ‖z n‖ ^ 2) := by
        linarith
      exact le_of_mul_le_mul_right h3 hpos
  have hδ : Tendsto (fun n => 1 - ‖z n‖ ^ 2) atTop (𝓝 0) := by
    have := (tendsto_const_nhds (x := (1 : ℝ))).sub (hesc.pow 2)
    simpa using this
  have hwz : Tendsto (fun n => ‖w - z n‖) atTop (𝓝 0) := by
    have hs : Tendsto (fun n => Real.sqrt (1 - ‖z n‖ ^ 2)) atTop (𝓝 0) := by
      have := (Real.continuous_sqrt.tendsto 0).comp hδ
      rw [Real.sqrt_zero] at this
      exact this
    apply squeeze_zero (fun n => norm_nonneg _) _ hs
    intro n
    rw [← Real.sqrt_sq (norm_nonneg (w - z n))]
    exact Real.sqrt_le_sqrt (hH n)
  refine ⟨w, hw1, ?_⟩
  rw [Metric.tendstoLocallyUniformlyOn_iff]
  intro ε hε x hx
  have hx1 : ‖x‖ < 1 := mem_ball_zero_iff.1 hx
  set ρ0 : ℝ := (‖x‖ + 1) / 2 with hρ0
  have hρ0x : ‖x‖ < ρ0 := by rw [hρ0]; linarith
  have hρ01 : ρ0 < 1 := by rw [hρ0]; linarith
  have hρ0p : 0 < ρ0 := lt_of_le_of_lt (norm_nonneg x) hρ0x
  refine ⟨ball 0 ρ0, mem_nhdsWithin_of_mem_nhds (isOpen_ball.mem_nhds (mem_ball_zero_iff.2 hρ0x)), ?_⟩
  have hC : Tendsto (fun n => ‖w - z n‖ + ρ0 / (1 - ρ0) * (1 - ‖z n‖ ^ 2)) atTop (𝓝 0) := by
    simpa using hwz.add (hδ.const_mul (ρ0 / (1 - ρ0)))
  filter_upwards [hC.eventually (gt_mem_nhds hε)] with n hn y hy
  have hy1 : ‖y‖ < 1 := lt_trans (mem_ball_zero_iff.1 hy) hρ01
  have hsp := P7.sp_iter hf hm n (a := 0) (z := y) (by simp) hy1
  have hmob0 : ‖P7.mob 0 y‖ = ‖y‖ := by simp [P7.mob]
  have hsp' : ‖P7.mob (z n) (f^[n] y)‖ ≤ ρ0 := by
    have := (mem_ball_zero_iff.1 hy).le
    rw [hmob0] at hsp
    exact hsp.trans this
  have hclose := P7.close_of_mob (P7.iter_mem hm n hy1) (hz n) hsp'
  have hle : ‖f^[n] y - z n‖ ≤ ρ0 / (1 - ρ0) * (1 - ‖z n‖ ^ 2) := by
    rw [div_mul_eq_mul_div, le_div_iff₀ (by linarith)]
    linarith
  calc dist w (f^[n] y) = ‖w - f^[n] y‖ := dist_eq_norm _ _
    _ ≤ ‖w - z n‖ + ‖z n - f^[n] y‖ := norm_sub_le_norm_sub_add_norm_sub _ _ _
    _ = ‖w - z n‖ + ‖f^[n] y - z n‖ := by rw [norm_sub_rev (z n)]
    _ ≤ ‖w - z n‖ + ρ0 / (1 - ρ0) * (1 - ‖z n‖ ^ 2) := by gcongr
    _ < ε := hn
