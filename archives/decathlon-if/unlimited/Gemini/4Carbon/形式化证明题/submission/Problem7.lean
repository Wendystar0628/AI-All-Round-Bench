import Mathlib.Analysis.Complex.Convex
import Mathlib.Analysis.Complex.OpenMapping
import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Topology.MetricSpace.Pseudo.Basic
import Mathlib.Topology.UniformSpace.LocallyUniformConvergence

section Problem7Aux

open Set Metric Filter Complex
open scoped Topology ComplexConjugate

private noncomputable def moebius (a z : ℂ) : ℂ :=
  (z - a) / (1 - conj a * z)

private lemma normSq_one_sub_conj_mul_sub (a z : ℂ) :
    Complex.normSq (1 - conj a * z) - Complex.normSq (z - a) =
      (1 - Complex.normSq a) * (1 - Complex.normSq z) := by
  simp only [Complex.normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re, Complex.one_im,
    Complex.mul_re, Complex.mul_im, Complex.conj_re, Complex.conj_im]
  ring

private lemma normSq_lt_one_of_norm_lt_one {z : ℂ} (hz : ‖z‖ < 1) : Complex.normSq z < 1 := by
  rw [← Complex.sq_norm]
  have h0 : 0 ≤ ‖z‖ := norm_nonneg z
  nlinarith

private lemma norm_lt_one_of_normSq_lt_one {z : ℂ} (hz : Complex.normSq z < 1) : ‖z‖ < 1 := by
  rw [← Complex.sq_norm] at hz
  have h0 : 0 ≤ ‖z‖ := norm_nonneg z
  nlinarith

private lemma one_sub_conj_mul_ne_zero {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    1 - conj a * z ≠ 0 := by
  intro h
  have h1 : conj a * z = 1 := (sub_eq_zero.mp h).symm
  have hn : ‖conj a * z‖ = 1 := by rw [h1, norm_one]
  rw [norm_mul, Complex.norm_conj] at hn
  have ha0 : 0 ≤ ‖a‖ := norm_nonneg a
  have hz0 : 0 ≤ ‖z‖ := norm_nonneg z
  nlinarith

private lemma norm_moebius_lt_one {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    ‖moebius a z‖ < 1 := by
  apply norm_lt_one_of_normSq_lt_one
  dsimp only [moebius]
  rw [map_div₀]
  have hden_ne : 1 - conj a * z ≠ 0 := one_sub_conj_mul_ne_zero ha hz
  have hden_pos : 0 < Complex.normSq (1 - conj a * z) := Complex.normSq_pos.mpr hden_ne
  rw [div_lt_one hden_pos]
  have hid := normSq_one_sub_conj_mul_sub a z
  have ha' : Complex.normSq a < 1 := normSq_lt_one_of_norm_lt_one ha
  have hz' : Complex.normSq z < 1 := normSq_lt_one_of_norm_lt_one hz
  nlinarith

private lemma moebius_self (a : ℂ) : moebius a a = 0 := by
  simp [moebius]

private lemma moebius_neg_zero (a : ℂ) : moebius (-a) 0 = a := by
  simp [moebius]

private lemma moebius_left_inv_alg {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    moebius (-a) (moebius a z) = z := by
  have hd1 : 1 - conj a * z ≠ 0 := one_sub_conj_mul_ne_zero ha hz
  have ha_sq : (1 : ℂ) - a * conj a ≠ 0 := by
    rw [Complex.mul_conj]
    intro h
    have hre := congrArg Complex.re h
    simp only [Complex.sub_re, Complex.one_re, Complex.ofReal_re, Complex.zero_re] at hre
    have : Complex.normSq a < 1 := normSq_lt_one_of_norm_lt_one ha
    linarith
  dsimp only [moebius]
  rw [map_neg, sub_neg_eq_add, neg_mul, sub_neg_eq_add]
  have hnum : (z - a) / (1 - conj a * z) + a = z * (1 - a * conj a) / (1 - conj a * z) := by
    rw [div_add' _ _ _ hd1]
    congr 1
    ring
  have hden : 1 + conj a * ((z - a) / (1 - conj a * z)) = (1 - a * conj a) / (1 - conj a * z) := by
    rw [mul_div_assoc', add_div' _ _ _ hd1]
    congr 1
    ring
  rw [hnum, hden, div_div_div_cancel_right₀ hd1, mul_div_cancel_right₀ z ha_sq]

private lemma moebius_right_inv {a w : ℂ} (ha : ‖a‖ < 1) (hw : ‖w‖ < 1) :
    moebius a (moebius (-a) w) = w := by
  have hna : ‖-a‖ < 1 := by simpa using ha
  simpa using moebius_left_inv_alg hna hw

private lemma differentiableOn_moebius {a : ℂ} (ha : ‖a‖ < 1) :
    DifferentiableOn ℂ (moebius a) (ball 0 1) := by
  refine DifferentiableOn.div (differentiableOn_id.sub (differentiableOn_const a))
    ((differentiableOn_const 1).sub ((differentiableOn_const (conj a)).mul differentiableOn_id)) ?_
  intro z hz
  exact one_sub_conj_mul_ne_zero ha (mem_ball_zero_iff.mp hz)

private lemma schwarz_pick {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    ‖moebius (f a) (f z)‖ ≤ ‖moebius a z‖ := by
  have hna : ‖-a‖ < 1 := by simpa using ha
  have hfa : ‖f a‖ < 1 := mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr ha))
  let g : ℂ → ℂ := fun w => moebius (f a) (f (moebius (-a) w))
  have hm_neg : MapsTo (moebius (-a)) (ball 0 1) (ball 0 1) := fun w hw =>
    mem_ball_zero_iff.mpr (norm_moebius_lt_one hna (mem_ball_zero_iff.mp hw))
  have hg_diff : DifferentiableOn ℂ g (ball 0 1) :=
    (differentiableOn_moebius hfa).comp (hf.comp (differentiableOn_moebius hna) hm_neg)
      (hm.comp hm_neg)
  have hg_maps : MapsTo g (ball 0 1) (closedBall 0 1) := by
    intro w hw
    have hfw : ‖f (moebius (-a) w)‖ < 1 :=
      mem_ball_zero_iff.mp (hm (hm_neg hw))
    exact mem_closedBall_zero_iff.mpr (norm_moebius_lt_one hfa hfw).le
  have hg0 : g 0 = 0 := by
    simp [g, moebius_neg_zero, moebius_self]
  have hw : ‖moebius a z‖ < 1 := norm_moebius_lt_one ha hz
  have hle := Complex.norm_le_norm_of_mapsTo_ball hg_diff hg_maps hg0 hw
  simpa [g, moebius_left_inv_alg ha hz] using hle

private lemma norm_moebius_scale_bound {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1)
    {u v : ℂ} (hu : ‖u‖ < 1) (hv : ‖v‖ < 1) :
    ‖moebius ((r : ℂ) * v) ((r : ℂ) * u)‖ ≤ 2 * r / (1 + r ^ 2) := by
  let ru : ℂ := (r : ℂ) * u
  let rv : ℂ := (r : ℂ) * v
  have hru : ‖ru‖ < 1 := by
    dsimp only [ru]
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith [norm_nonneg u]
  have hrv : ‖rv‖ < 1 := by
    dsimp only [rv]
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith [norm_nonneg v]
  have hden_ne : 1 - conj rv * ru ≠ 0 := one_sub_conj_mul_ne_zero hrv hru
  have hden_pos : 0 < Complex.normSq (1 - conj rv * ru) := Complex.normSq_pos.mpr hden_ne
  have hden_le : Complex.normSq (1 - conj rv * ru) ≤ (1 + r ^ 2) ^ 2 := by
    rw [← Complex.sq_norm]
    have h1 : ‖(1 : ℂ) - conj rv * ru‖ ≤ 1 + r ^ 2 := by
      calc ‖(1 : ℂ) - conj rv * ru‖ ≤ ‖(1 : ℂ)‖ + ‖conj rv * ru‖ := norm_sub_le _ _
        _ = 1 + ‖rv‖ * ‖ru‖ := by rw [norm_one, norm_mul, Complex.norm_conj]
        _ ≤ 1 + r * r := by
          have hru_le : ‖ru‖ ≤ r := by
            dsimp only [ru]
            rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
            nlinarith [norm_nonneg u]
          have hrv_le : ‖rv‖ ≤ r := by
            dsimp only [rv]
            rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
            nlinarith [norm_nonneg v]
          nlinarith [norm_nonneg ru, norm_nonneg rv]
        _ = 1 + r ^ 2 := by ring
    nlinarith [norm_nonneg ((1 : ℂ) - conj rv * ru)]
  have hnum_ge : (1 - r ^ 2) ^ 2 ≤ (1 - Complex.normSq rv) * (1 - Complex.normSq ru) := by
    have h1 : Complex.normSq rv ≤ r ^ 2 := by
      rw [← Complex.sq_norm]
      dsimp only [rv]
      rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le, mul_pow]
      have : ‖v‖ ^ 2 ≤ 1 := by nlinarith [norm_nonneg v]
      nlinarith [sq_nonneg r]
    have h2 : Complex.normSq ru ≤ r ^ 2 := by
      rw [← Complex.sq_norm]
      dsimp only [ru]
      rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le, mul_pow]
      have : ‖u‖ ^ 2 ≤ 1 := by nlinarith [norm_nonneg u]
      nlinarith [sq_nonneg r]
    have hr2 : 0 ≤ 1 - r ^ 2 := by nlinarith
    have h1' : 1 - r ^ 2 ≤ 1 - Complex.normSq rv := by linarith
    have h2' : 1 - r ^ 2 ≤ 1 - Complex.normSq ru := by linarith
    calc (1 - r ^ 2) ^ 2 = (1 - r ^ 2) * (1 - r ^ 2) := sq _
      _ ≤ (1 - Complex.normSq rv) * (1 - Complex.normSq ru) :=
        mul_le_mul h1' h2' hr2 (by linarith)
  have hid := normSq_one_sub_conj_mul_sub rv ru
  have hquot : (1 - r ^ 2) ^ 2 / (1 + r ^ 2) ^ 2 ≤
      1 - Complex.normSq (moebius rv ru) := by
    dsimp only [moebius]
    rw [map_div₀, one_sub_div hden_pos.ne', hid]
    have hp1 : 0 < (1 + r ^ 2) ^ 2 := by positivity
    rw [div_le_div_iff₀ hp1 hden_pos]
    have h0 : 0 ≤ (1 - r ^ 2) ^ 2 := sq_nonneg _
    nlinarith
  have hsq : ‖moebius rv ru‖ ^ 2 ≤ (2 * r / (1 + r ^ 2)) ^ 2 := by
    rw [Complex.sq_norm]
    have halg : 1 - (1 - r ^ 2) ^ 2 / (1 + r ^ 2) ^ 2 = (2 * r / (1 + r ^ 2)) ^ 2 := by
      have hp : 1 + r ^ 2 ≠ 0 := by positivity
      field_simp [hp]
      ring
    linarith
  have hK_nonneg : 0 ≤ 2 * r / (1 + r ^ 2) := by positivity
  nlinarith [norm_nonneg (moebius rv ru)]

private lemma moebius_scale_le {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1)
    {u v : ℂ} (hu : ‖u‖ < 1) (hv : ‖v‖ < 1) :
    ‖moebius ((r : ℂ) * v) ((r : ℂ) * u)‖ ≤ (2 * r / (1 + r ^ 2)) * ‖moebius v u‖ := by
  have hnv : ‖-v‖ < 1 := by simpa using hv
  have hrv : ‖(r : ℂ) * v‖ < 1 := by
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    nlinarith [norm_nonneg v]
  let K : ℝ := 2 * r / (1 + r ^ 2)
  let Ψ : ℂ → ℂ := fun w => moebius ((r : ℂ) * v) ((r : ℂ) * moebius (-v) w)
  have hm_neg : MapsTo (moebius (-v)) (ball 0 1) (ball 0 1) := fun w hw =>
    mem_ball_zero_iff.mpr (norm_moebius_lt_one hnv (mem_ball_zero_iff.mp hw))
  have hm_scale : MapsTo (fun z : ℂ => (r : ℂ) * z) (ball 0 1) (ball 0 1) := by
    intro z hz
    rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    have hz' : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
    nlinarith [norm_nonneg z]
  have hΨ_diff : DifferentiableOn ℂ Ψ (ball 0 1) :=
    (differentiableOn_moebius hrv).comp
      (((differentiableOn_const (r : ℂ)).mul differentiableOn_id).comp
        (differentiableOn_moebius hnv) hm_neg)
      (hm_scale.comp hm_neg)
  have hΨ0 : Ψ 0 = 0 := by
    simp [Ψ, moebius_neg_zero, moebius_self]
  have hΨ_maps : MapsTo Ψ (ball 0 1) (closedBall (Ψ 0) K) := by
    rw [hΨ0]
    intro w hw
    rw [mem_closedBall_zero_iff]
    exact norm_moebius_scale_bound hr0 hr1 (mem_ball_zero_iff.mp (hm_neg hw)) hv
  have hw : moebius v u ∈ ball (0 : ℂ) 1 :=
    mem_ball_zero_iff.mpr (norm_moebius_lt_one hv hu)
  have hle := Complex.dist_le_div_mul_dist_of_mapsTo_ball hΨ_diff hΨ_maps hw
  rw [hΨ0, div_one, dist_zero_right, dist_zero_right] at hle
  simpa [Ψ, K, moebius_left_inv_alg hv hu] using hle

private lemma norm_sub_le_two_mul_moebius {u v : ℂ} (hu : ‖u‖ < 1) (hv : ‖v‖ < 1) :
    ‖u - v‖ ≤ 2 * ‖moebius v u‖ := by
  have hden_ne : 1 - conj v * u ≠ 0 := one_sub_conj_mul_ne_zero hv hu
  have heq : u - v = (1 - conj v * u) * moebius v u := by
    dsimp only [moebius]
    exact (mul_div_cancel₀ _ hden_ne).symm
  rw [heq, norm_mul]
  have hden_le : ‖(1 : ℂ) - conj v * u‖ ≤ 2 := by
    calc ‖(1 : ℂ) - conj v * u‖ ≤ ‖(1 : ℂ)‖ + ‖conj v * u‖ := norm_sub_le _ _
      _ = 1 + ‖v‖ * ‖u‖ := by rw [norm_one, norm_mul, Complex.norm_conj]
      _ ≤ 2 := by nlinarith [norm_nonneg u, norm_nonneg v]
  exact mul_le_mul_of_nonneg_right hden_le (norm_nonneg _)

private lemma exists_fixed_scale {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1) :
    ∃ a ∈ ball (0 : ℂ) 1, (r : ℂ) * f a = a := by
  let g : ℂ → ℂ := fun z => (r : ℂ) * f z
  let K : ℝ := 2 * r / (1 + r ^ 2)
  have hK_lt1 : K < 1 := by
    dsimp only [K]
    rw [div_lt_one (by positivity)]
    have : 0 < (1 - r) ^ 2 := sq_pos_of_pos (by linarith)
    nlinarith
  have hK_nonneg : 0 ≤ K := by
    dsimp only [K]
    positivity
  have hg_contr : ∀ u v : ℂ, ‖u‖ < 1 → ‖v‖ < 1 → ‖moebius (g v) (g u)‖ ≤ K * ‖moebius v u‖ := by
    intro u v hu hv
    have hfu : ‖f u‖ < 1 := mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr hu))
    have hfv : ‖f v‖ < 1 := mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr hv))
    calc ‖moebius (g v) (g u)‖ ≤ K * ‖moebius (f v) (f u)‖ :=
          moebius_scale_le hr0 hr1 hfu hfv
      _ ≤ K * ‖moebius v u‖ :=
          mul_le_mul_of_nonneg_left (schwarz_pick hf hm hv hu) hK_nonneg
  let z : ℕ → ℂ := fun n => g^[n] 0
  have hz_mem : ∀ n, ‖z n‖ ≤ r := by
    intro n
    induction n with
    | zero => simp [z, hr0.le]
    | succ n ih =>
      have hstep : z (n + 1) = g (z n) := Function.iterate_succ_apply' g n 0
      rw [hstep]
      dsimp only [g]
      rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
      have hzn : ‖z n‖ < 1 := lt_of_le_of_lt ih hr1
      have hfzn : ‖f (z n)‖ < 1 := mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr hzn))
      nlinarith
  have hz_lt1 : ∀ n, ‖z n‖ < 1 := fun n => lt_of_le_of_lt (hz_mem n) hr1
  have hmoeb_pow : ∀ n, ‖moebius (z n) (z (n + 1))‖ ≤ K ^ n := by
    intro n
    induction n with
    | zero =>
      rw [pow_zero]
      exact (norm_moebius_lt_one (hz_lt1 0) (hz_lt1 1)).le
    | succ n ih =>
      have hstep : z (n + 2) = g (z (n + 1)) := Function.iterate_succ_apply' g (n + 1) 0
      have hstep' : z (n + 1) = g (z n) := Function.iterate_succ_apply' g n 0
      have hcontr := hg_contr (z (n + 1)) (z n) (hz_lt1 (n + 1)) (hz_lt1 n)
      rw [← hstep, ← hstep'] at hcontr
      rw [pow_succ']
      exact hcontr.trans (mul_le_mul_of_nonneg_left ih hK_nonneg)
  have hdist : ∀ n, dist (z n) (z (n + 1)) ≤ 2 * K ^ n := by
    intro n
    rw [dist_comm, dist_eq_norm]
    exact (norm_sub_le_two_mul_moebius (hz_lt1 (n + 1)) (hz_lt1 n)).trans
      (mul_le_mul_of_nonneg_left (hmoeb_pow n) (by norm_num))
  have hcauchy : CauchySeq z := cauchySeq_of_le_geometric K 2 hK_lt1 hdist
  obtain ⟨a, ha_tendsto⟩ := cauchySeq_tendsto_of_complete hcauchy
  have ha_le_r : a ∈ closedBall (0 : ℂ) r :=
    isClosed_closedBall.mem_of_tendsto ha_tendsto
      (Eventually.of_forall fun n => mem_closedBall_zero_iff.mpr (hz_mem n))
  have ha_ball : a ∈ ball (0 : ℂ) 1 :=
    mem_ball_zero_iff.mpr (lt_of_le_of_lt (mem_closedBall_zero_iff.mp ha_le_r) hr1)
  have hf_cont : ContinuousAt f a :=
    hf.continuousOn.continuousAt (isOpen_ball.mem_nhds ha_ball)
  have hg_cont : ContinuousAt g a := continuousAt_const.mul hf_cont
  have hlim1 : Tendsto (fun n => z (n + 1)) atTop (𝓝 a) :=
    (tendsto_add_atTop_iff_nat 1).mpr ha_tendsto
  have hlim2 : Tendsto (fun n => z (n + 1)) atTop (𝓝 (g a)) := by
    have heq : (fun n => z (n + 1)) = fun n => g (z n) :=
      funext fun n => Function.iterate_succ_apply' g n 0
    rw [heq]
    exact hg_cont.tendsto.comp ha_tendsto
  exact ⟨a, ha_ball, tendsto_nhds_unique hlim2 hlim1⟩

private lemma exists_wolff_point {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1)) (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z ∈ ball (0 : ℂ) 1,
      Complex.normSq (w - f z) / (1 - Complex.normSq (f z)) ≤
        Complex.normSq (w - z) / (1 - Complex.normSq z) := by
  let r : ℕ → ℝ := fun k => 1 - 1 / ((k : ℝ) + 2)
  have hr0 : ∀ k, 0 < r k := by
    intro k
    dsimp only [r]
    have : (1 : ℝ) < (k : ℝ) + 2 := by linarith [Nat.cast_nonneg (α := ℝ) k]
    rw [sub_pos, div_lt_one (by linarith)]
    exact this
  have hr1 : ∀ k, r k < 1 := by
    intro k
    dsimp only [r]
    have : 0 < 1 / ((k : ℝ) + 2) := by positivity
    linarith
  have hr_tendsto : Tendsto r atTop (𝓝 1) := by
    have h1 : Tendsto (fun k : ℕ => ((k : ℝ) + 2)) atTop atTop :=
      tendsto_natCast_atTop_atTop.atTop_add tendsto_const_nhds
    have h2 : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 2)) atTop (𝓝 0) :=
      tendsto_const_nhds.div_atTop h1
    simpa [r] using tendsto_const_nhds.sub h2
  choose a ha_ball ha_eq using fun k => exists_fixed_scale hf hm (hr0 k) (hr1 k)
  have ha_closed : ∀ k, a k ∈ closedBall (0 : ℂ) 1 :=
    fun k => ball_subset_closedBall (ha_ball k)
  obtain ⟨w, hw_closed, σ, hσ_mono, haσ_tendsto⟩ :=
    (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq ha_closed
  have hrσ_tendsto : Tendsto (r ∘ σ) atTop (𝓝 1) :=
    hr_tendsto.comp hσ_mono.tendsto_atTop
  have hfσ_eq : ∀ k, f (a (σ k)) = ((r (σ k) : ℂ))⁻¹ * a (σ k) := by
    intro k
    have hne : (r (σ k) : ℂ) ≠ 0 := Complex.ofReal_ne_zero.mpr (hr0 (σ k)).ne'
    calc f (a (σ k)) = ((r (σ k) : ℂ))⁻¹ * ((r (σ k) : ℂ) * f (a (σ k))) :=
          (inv_mul_cancel_left₀ hne _).symm
      _ = ((r (σ k) : ℂ))⁻¹ * a (σ k) := by rw [ha_eq (σ k)]
  have hfσ_tendsto : Tendsto (fun k => f (a (σ k))) atTop (𝓝 w) := by
    simp_rw [hfσ_eq]
    have hrc : Tendsto (fun k => ((r (σ k) : ℂ))⁻¹) atTop (𝓝 ((1 : ℂ)⁻¹)) :=
      ((Complex.continuous_ofReal.tendsto 1).comp hrσ_tendsto).inv₀ one_ne_zero
    simpa using hrc.mul haσ_tendsto
  have hw_norm : ‖w‖ = 1 := by
    have hle : ‖w‖ ≤ 1 := mem_closedBall_zero_iff.mp hw_closed
    rcases lt_or_eq_of_le hle with hlt | heq
    · exfalso
      have hw_ball : w ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr hlt
      have hf_cont : ContinuousAt f w :=
        hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hw_ball)
      have hfw : Tendsto (fun k => f (a (σ k))) atTop (𝓝 (f w)) :=
        hf_cont.tendsto.comp haσ_tendsto
      exact hfix w hw_ball (tendsto_nhds_unique hfw hfσ_tendsto)
    · exact heq
  refine ⟨w, hw_norm, fun z hz => ?_⟩
  have hz_norm : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
  have hfz_norm : ‖f z‖ < 1 := mem_ball_zero_iff.mp (hm hz)
  have hz_sq : 0 < 1 - Complex.normSq z := sub_pos.mpr (normSq_lt_one_of_norm_lt_one hz_norm)
  have hfz_sq : 0 < 1 - Complex.normSq (f z) := sub_pos.mpr (normSq_lt_one_of_norm_lt_one hfz_norm)
  have hstep : ∀ k,
      Complex.normSq (1 - conj (f (a (σ k))) * f z) / (1 - Complex.normSq (f z)) ≤
        Complex.normSq (1 - conj (a (σ k)) * z) / (1 - Complex.normSq z) := by
    intro k
    let b := a (σ k)
    have hb_norm : ‖b‖ < 1 := mem_ball_zero_iff.mp (ha_ball (σ k))
    have hfb_norm : ‖f b‖ < 1 := mem_ball_zero_iff.mp (hm (ha_ball (σ k)))
    have hsp : ‖moebius (f b) (f z)‖ ≤ ‖moebius b z‖ :=
      schwarz_pick hf hm hb_norm hz_norm
    have hsp_sq : Complex.normSq (moebius (f b) (f z)) ≤ Complex.normSq (moebius b z) := by
      rw [← Complex.sq_norm, ← Complex.sq_norm]
      nlinarith [norm_nonneg (moebius (f b) (f z))]
    have h1 : 1 - Complex.normSq (moebius b z) ≤ 1 - Complex.normSq (moebius (f b) (f z)) := by
      linarith
    have hd1_pos : 0 < Complex.normSq (1 - conj b * z) :=
      Complex.normSq_pos.mpr (one_sub_conj_mul_ne_zero hb_norm hz_norm)
    have hd2_pos : 0 < Complex.normSq (1 - conj (f b) * f z) :=
      Complex.normSq_pos.mpr (one_sub_conj_mul_ne_zero hfb_norm hfz_norm)
    have hid1 : 1 - Complex.normSq (moebius b z) =
        (1 - Complex.normSq b) * (1 - Complex.normSq z) / Complex.normSq (1 - conj b * z) := by
      dsimp only [moebius]
      rw [map_div₀, one_sub_div hd1_pos.ne', normSq_one_sub_conj_mul_sub]
    have hid2 : 1 - Complex.normSq (moebius (f b) (f z)) =
        (1 - Complex.normSq (f b)) * (1 - Complex.normSq (f z)) /
          Complex.normSq (1 - conj (f b) * f z) := by
      dsimp only [moebius]
      rw [map_div₀, one_sub_div hd2_pos.ne', normSq_one_sub_conj_mul_sub]
    rw [hid1, hid2, div_le_div_iff₀ hd1_pos hd2_pos] at h1
    have hb_le_fb : Complex.normSq b ≤ Complex.normSq (f b) := by
      rw [← Complex.sq_norm, ← Complex.sq_norm]
      have hbn : ‖b‖ = r (σ k) * ‖f b‖ := by
        have hbeq : b = (r (σ k) : ℂ) * f b := (ha_eq (σ k)).symm
        conv_lhs => rw [hbeq]
        rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg (hr0 (σ k)).le]
      rw [hbn, mul_pow]
      have hr2_le : r (σ k) ^ 2 ≤ 1 := by
        have hr_le : r (σ k) ≤ 1 := (hr1 (σ k)).le
        have hr_nn : 0 ≤ r (σ k) := (hr0 (σ k)).le
        nlinarith
      nlinarith [sq_nonneg ‖f b‖]
    have hfb_le_b : 1 - Complex.normSq (f b) ≤ 1 - Complex.normSq b := by linarith
    have hb_sq_pos : 0 < 1 - Complex.normSq b :=
      sub_pos.mpr (normSq_lt_one_of_norm_lt_one hb_norm)
    have hcross : Complex.normSq (1 - conj (f b) * f z) * (1 - Complex.normSq z) *
        (1 - Complex.normSq b) ≤
        Complex.normSq (1 - conj b * z) * (1 - Complex.normSq (f z)) *
          (1 - Complex.normSq b) := by
      calc Complex.normSq (1 - conj (f b) * f z) * (1 - Complex.normSq z) * (1 - Complex.normSq b)
          = (1 - Complex.normSq b) * (1 - Complex.normSq z) *
              Complex.normSq (1 - conj (f b) * f z) := by ring
        _ ≤ (1 - Complex.normSq (f b)) * (1 - Complex.normSq (f z)) *
              Complex.normSq (1 - conj b * z) := h1
        _ ≤ (1 - Complex.normSq b) * (1 - Complex.normSq (f z)) *
              Complex.normSq (1 - conj b * z) := by
              have hnn : 0 ≤ (1 - Complex.normSq (f z)) * Complex.normSq (1 - conj b * z) :=
                mul_nonneg hfz_sq.le hd1_pos.le
              nlinarith
        _ = Complex.normSq (1 - conj b * z) * (1 - Complex.normSq (f z)) *
              (1 - Complex.normSq b) := by ring
    have hcross' : Complex.normSq (1 - conj (f b) * f z) * (1 - Complex.normSq z) ≤
        Complex.normSq (1 - conj b * z) * (1 - Complex.normSq (f z)) :=
      le_of_mul_le_mul_right hcross hb_sq_pos
    exact (div_le_div_iff₀ hfz_sq hz_sq).mpr hcross'
  have hlhs_tendsto : Tendsto
      (fun k => Complex.normSq (1 - conj (f (a (σ k))) * f z) / (1 - Complex.normSq (f z)))
      atTop (𝓝 (Complex.normSq (1 - conj w * f z) / (1 - Complex.normSq (f z)))) := by
    refine Tendsto.div_const ?_ _
    exact Complex.continuous_normSq.continuousAt.tendsto.comp
      (tendsto_const_nhds.sub ((Complex.continuous_conj.tendsto w).comp hfσ_tendsto |>.mul
        tendsto_const_nhds))
  have hrhs_tendsto : Tendsto
      (fun k => Complex.normSq (1 - conj (a (σ k)) * z) / (1 - Complex.normSq z))
      atTop (𝓝 (Complex.normSq (1 - conj w * z) / (1 - Complex.normSq z))) := by
    refine Tendsto.div_const ?_ _
    exact Complex.continuous_normSq.continuousAt.tendsto.comp
      (tendsto_const_nhds.sub ((Complex.continuous_conj.tendsto w).comp haσ_tendsto |>.mul
        tendsto_const_nhds))
  have hlim_le := le_of_tendsto_of_tendsto hlhs_tendsto hrhs_tendsto
    (Eventually.of_forall hstep)
  have hnormSq_eq : ∀ u : ℂ, Complex.normSq (1 - conj w * u) = Complex.normSq (w - u) := by
    intro u
    have hw_sq : Complex.normSq w = 1 := by
      rw [← Complex.sq_norm, hw_norm, one_pow]
    have hw_mul : conj w * w = 1 := by
      rw [mul_comm, Complex.mul_conj, hw_sq, Complex.ofReal_one]
    have hfac : 1 - conj w * u = conj w * (w - u) := by
      rw [mul_sub, hw_mul]
    rw [hfac, map_mul, Complex.normSq_conj, hw_sq, one_mul]
  rwa [hnormSq_eq (f z), hnormSq_eq z] at hlim_le

private lemma tendsto_of_monotone_of_subseq {x : ℕ → ℝ} (hx : Monotone x)
    {σ : ℕ → ℕ} (hσ : StrictMono σ) {L : ℝ} (hlim : Tendsto (x ∘ σ) atTop (𝓝 L)) :
    Tendsto x atTop (𝓝 L) := by
  have hx_le : ∀ n, x n ≤ L := by
    intro n
    have hle_ev : ∀ᶠ k in atTop, x n ≤ (x ∘ σ) k := by
      filter_upwards [Filter.eventually_ge_atTop n] with k hk
      exact hx (le_trans hk (hσ.id_le k))
    exact ge_of_tendsto hlim hle_ev
  rw [Metric.tendsto_atTop] at hlim ⊢
  intro ε hε
  obtain ⟨K, hK⟩ := hlim ε hε
  refine ⟨σ K, fun n hn => ?_⟩
  have h1 := hK K le_rfl
  dsimp only [Function.comp_apply] at h1
  rw [Real.dist_eq] at h1 ⊢
  have h2 : L - ε < x (σ K) := by
    have := abs_lt.mp h1
    linarith
  have h3 : x (σ K) ≤ x n := hx hn
  have h4 : x n ≤ L := hx_le n
  rw [abs_lt]
  exact ⟨by linarith, by linarith⟩

private lemma problem7_aux (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : MapsTo f (ball 0 1) (ball 0 1))
    (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w) atTop (ball 0 1) := by
  obtain ⟨w, hw_norm, hwolff⟩ := exists_wolff_point hf hm hfix
  have hw_ne : w ≠ 0 := by
    intro h0
    rw [h0, norm_zero] at hw_norm
    norm_num at hw_norm
  have hw_sq : Complex.normSq w = 1 := by
    rw [← Complex.sq_norm, hw_norm, one_pow]
  -- Right half-plane Hplane = {ζ : ℂ | 0 < ζ.re}
  let Hplane : Set ℂ := {ζ : ℂ | 0 < ζ.re}
  have hH_open : IsOpen Hplane := isOpen_lt continuous_const Complex.continuous_re
  have hH_preconn : IsPreconnected Hplane := (convex_halfSpace_re_gt 0).isPreconnected
  let Cmap : ℂ → ℂ := fun z => (w + z) / (w - z)
  let Dmap : ℂ → ℂ := fun ζ => w * (ζ - 1) / (ζ + 1)
  have hw_sub_ne : ∀ z ∈ ball (0 : ℂ) 1, w - z ≠ 0 := by
    intro z hz hsub
    have heq : w = z := sub_eq_zero.mp hsub
    have hlt : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
    rw [← heq, hw_norm] at hlt
    exact lt_irrefl 1 hlt
  have hζ_add_ne : ∀ ζ ∈ Hplane, ζ + 1 ≠ 0 := by
    intro ζ hζ hadd
    have hre := congrArg Complex.re hadd
    simp only [Complex.add_re, Complex.one_re, Complex.zero_re] at hre
    have : 0 < ζ.re := hζ
    linarith
  have hC_re : ∀ z ∈ ball (0 : ℂ) 1,
      (Cmap z).re = (1 - Complex.normSq z) / Complex.normSq (w - z) := by
    intro z _
    dsimp only [Cmap]
    rw [Complex.div_re, ← add_div]
    congr 1
    have hnum : (w + z).re * (w - z).re + (w + z).im * (w - z).im =
        Complex.normSq w - Complex.normSq z := by
      simp only [Complex.normSq_apply, Complex.add_re, Complex.sub_re,
        Complex.add_im, Complex.sub_im]
      ring
    rw [hnum, hw_sq]
  have hC_maps : MapsTo Cmap (ball 0 1) Hplane := by
    intro z hz
    show 0 < (Cmap z).re
    rw [hC_re z hz]
    have hz1 : Complex.normSq z < 1 := normSq_lt_one_of_norm_lt_one (mem_ball_zero_iff.mp hz)
    have hd : 0 < Complex.normSq (w - z) := Complex.normSq_pos.mpr (hw_sub_ne z hz)
    exact div_pos (by linarith) hd
  have hD_maps : MapsTo Dmap Hplane (ball 0 1) := by
    intro ζ hζ
    rw [mem_ball_zero_iff]
    apply norm_lt_one_of_normSq_lt_one
    dsimp only [Dmap]
    rw [map_div₀, map_mul, hw_sq, one_mul]
    have hd : 0 < Complex.normSq (ζ + 1) := Complex.normSq_pos.mpr (hζ_add_ne ζ hζ)
    rw [div_lt_one hd]
    have hdiff : Complex.normSq (ζ + 1) - Complex.normSq (ζ - 1) = 4 * ζ.re := by
      simp only [Complex.normSq_apply, Complex.add_re, Complex.sub_re, Complex.one_re,
        Complex.add_im, Complex.sub_im, Complex.one_im]
      ring
    have hre : 0 < ζ.re := hζ
    linarith
  have hCD : ∀ ζ ∈ Hplane, Cmap (Dmap ζ) = ζ := by
    intro ζ hζ
    have hd : ζ + 1 ≠ 0 := hζ_add_ne ζ hζ
    dsimp only [Cmap, Dmap]
    have hnum : w + w * (ζ - 1) / (ζ + 1) = 2 * w * ζ / (ζ + 1) := by
      rw [add_div' _ _ _ hd]
      congr 1
      ring
    have hden : w - w * (ζ - 1) / (ζ + 1) = 2 * w / (ζ + 1) := by
      rw [sub_div' hd]
      congr 1
      ring
    rw [hnum, hden, div_div_div_cancel_right₀ hd]
    have h2w : 2 * w ≠ 0 := mul_ne_zero two_ne_zero hw_ne
    exact mul_div_cancel_left₀ ζ h2w
  have hDC : ∀ z ∈ ball (0 : ℂ) 1, Dmap (Cmap z) = z := by
    intro z hz
    have hd : w - z ≠ 0 := hw_sub_ne z hz
    dsimp only [Cmap, Dmap]
    have hnum : w * ((w + z) / (w - z) - 1) = 2 * w * z / (w - z) := by
      rw [div_sub_one hd, mul_div_assoc']
      congr 1
      ring
    have hden : (w + z) / (w - z) + 1 = 2 * w / (w - z) := by
      rw [div_add_one hd]
      congr 1
      ring
    rw [hnum, hden, div_div_div_cancel_right₀ hd]
    have h2w : 2 * w ≠ 0 := mul_ne_zero two_ne_zero hw_ne
    exact mul_div_cancel_left₀ z h2w
  have hC_diff : DifferentiableOn ℂ Cmap (ball 0 1) :=
    DifferentiableOn.div ((differentiableOn_const w).add differentiableOn_id)
      ((differentiableOn_const w).sub differentiableOn_id) hw_sub_ne
  have hD_diff : DifferentiableOn ℂ Dmap Hplane :=
    DifferentiableOn.div
      ((differentiableOn_const w).mul (differentiableOn_id.sub (differentiableOn_const 1)))
      (differentiableOn_id.add (differentiableOn_const 1)) hζ_add_ne
  let F : ℂ → ℂ := fun ζ => Cmap (f (Dmap ζ))
  have hF_maps : MapsTo F Hplane Hplane := hC_maps.comp (hm.comp hD_maps)
  have hF_diff : DifferentiableOn ℂ F Hplane :=
    hC_diff.comp (hf.comp hD_diff hD_maps) (hm.comp hD_maps)
  have hF_fix : ∀ ζ ∈ Hplane, F ζ ≠ ζ := by
    intro ζ hζ heq
    have h1 := congrArg Dmap heq
    dsimp only [F] at h1
    rw [hDC (f (Dmap ζ)) (hm (hD_maps hζ))] at h1
    exact hfix (Dmap ζ) (hD_maps hζ) h1
  have hF_re_le : ∀ ζ ∈ Hplane, ζ.re ≤ (F ζ).re := by
    intro ζ hζ
    let z := Dmap ζ
    have hz : z ∈ ball (0 : ℂ) 1 := hD_maps hζ
    have hfz : f z ∈ ball (0 : ℂ) 1 := hm hz
    have hCζ : Cmap z = ζ := hCD ζ hζ
    change ζ.re ≤ (Cmap (f z)).re
    rw [← hCζ, hC_re z hz, hC_re (f z) hfz]
    have hw_ineq := hwolff z hz
    have hz_pos : 0 < 1 - Complex.normSq z :=
      sub_pos.mpr (normSq_lt_one_of_norm_lt_one (mem_ball_zero_iff.mp hz))
    have hfz_pos : 0 < 1 - Complex.normSq (f z) :=
      sub_pos.mpr (normSq_lt_one_of_norm_lt_one (mem_ball_zero_iff.mp hfz))
    have hdw_pos : 0 < Complex.normSq (w - z) := Complex.normSq_pos.mpr (hw_sub_ne z hz)
    have hdfw_pos : 0 < Complex.normSq (w - f z) := Complex.normSq_pos.mpr (hw_sub_ne (f z) hfz)
    rw [div_le_div_iff₀ hdw_pos hdfw_pos]
    rw [div_le_div_iff₀ hfz_pos hz_pos] at hw_ineq
    linarith
  have hf_iter_mem : ∀ n, MapsTo (f^[n]) (ball 0 1) (ball 0 1) := by
    intro n
    induction n with
    | zero => exact fun _ hz => hz
    | succ n ih =>
      intro z hz
      rw [Function.iterate_succ_apply']
      exact hm (ih hz)
  have hF_iter_conj : ∀ n, ∀ z ∈ ball (0 : ℂ) 1, F^[n] (Cmap z) = Cmap (f^[n] z) := by
    intro n
    induction n with
    | zero => intro z _; rfl
    | succ n ih =>
      intro z hz
      rw [Function.iterate_succ_apply', ih z hz]
      dsimp only [F]
      rw [hDC (f^[n] z) (hf_iter_mem n hz), Function.iterate_succ_apply']
  have hw_sub_iter : ∀ n, ∀ z ∈ ball (0 : ℂ) 1,
      w - f^[n] z = 2 * w / (F^[n] (Cmap z) + 1) := by
    intro n z hz
    have hfn_mem : f^[n] z ∈ ball (0 : ℂ) 1 := hf_iter_mem n hz
    have hζ_mem : F^[n] (Cmap z) ∈ Hplane := by
      rw [hF_iter_conj n z hz]
      exact hC_maps hfn_mem
    have hd : F^[n] (Cmap z) + 1 ≠ 0 := hζ_add_ne _ hζ_mem
    have hfn_eq : f^[n] z = Dmap (F^[n] (Cmap z)) := by
      rw [hF_iter_conj n z hz, hDC _ hfn_mem]
    rw [hfn_eq]
    dsimp only [Dmap]
    rw [sub_div' hd]
    congr 1
    ring
  -- Pointwise convergence F^[n] ζ₀ → ∞ in norm for every ζ₀ ∈ Hplane
  let G : ℂ → ℂ := fun ζ => F ζ - ζ
  have hG_diff : DifferentiableOn ℂ G Hplane := hF_diff.sub differentiableOn_id
  have hG_anal : AnalyticOnNhd ℂ G Hplane := hG_diff.analyticOnNhd hH_open
  have hF_norm_atTop : ∀ ζ₀ ∈ Hplane, ∀ R : ℝ, ∀ᶠ n : ℕ in atTop, R < ‖F^[n] ζ₀‖ := by
    rcases hG_anal.is_constant_or_isOpen hH_preconn with ⟨c, hc⟩ | hG_open
    · -- Branch A: F ζ = ζ + c for all ζ ∈ Hplane
      have h1_mem : (1 : ℂ) ∈ Hplane := by show (0 : ℝ) < (1 : ℂ).re; simp
      have hc_ne : c ≠ 0 := by
        intro hc0
        have := hc 1 h1_mem
        dsimp only [G] at this
        rw [hc0, sub_eq_zero] at this
        exact hF_fix 1 h1_mem this
      have hc_pos : 0 < ‖c‖ := norm_pos_iff.mpr hc_ne
      have hF_iter_mem : ∀ n, ∀ ζ₀ ∈ Hplane, F^[n] ζ₀ ∈ Hplane := by
        intro n
        induction n with
        | zero => exact fun _ h => h
        | succ n ih =>
          intro ζ₀ hζ₀
          rw [Function.iterate_succ_apply']
          exact hF_maps (ih ζ₀ hζ₀)
      have hF_iter_eq : ∀ n : ℕ, ∀ ζ₀ ∈ Hplane, F^[n] ζ₀ = ζ₀ + (n : ℂ) * c := by
        intro n
        induction n with
        | zero => intro ζ₀ _; simp
        | succ n ih =>
          intro ζ₀ hζ₀
          rw [Function.iterate_succ_apply']
          have hmem : F^[n] ζ₀ ∈ Hplane := hF_iter_mem n ζ₀ hζ₀
          have hstep' : F (F^[n] ζ₀) = F^[n] ζ₀ + c := by
            have hG := hc (F^[n] ζ₀) hmem
            dsimp only [G] at hG
            linear_combination hG
          rw [hstep', ih ζ₀ hζ₀]
          push_cast
          ring
      intro ζ₀ hζ₀ R
      obtain ⟨N, hN⟩ := exists_nat_gt ((R + ‖ζ₀‖) / ‖c‖)
      filter_upwards [Filter.eventually_ge_atTop N] with n hn
      rw [hF_iter_eq n ζ₀ hζ₀]
      have htri : ‖(n : ℂ) * c‖ ≤ ‖ζ₀ + (n : ℂ) * c‖ + ‖ζ₀‖ := by
        calc ‖(n : ℂ) * c‖ = ‖(ζ₀ + (n : ℂ) * c) - ζ₀‖ := by ring_nf
          _ ≤ ‖ζ₀ + (n : ℂ) * c‖ + ‖ζ₀‖ := norm_sub_le _ _
      rw [norm_mul, Complex.norm_natCast] at htri
      have hn_cast : ((R + ‖ζ₀‖) / ‖c‖) < (n : ℝ) :=
        lt_of_lt_of_le hN (Nat.cast_le.mpr hn)
      have hmul : R + ‖ζ₀‖ < (n : ℝ) * ‖c‖ := (div_lt_iff₀ hc_pos).mp hn_cast
      linarith
    · -- Branch B: G is open on Hplane, so ζ.re < (F ζ).re for all ζ ∈ Hplane
      have hF_re_lt : ∀ ζ ∈ Hplane, ζ.re < (F ζ).re := by
        intro ζ hζ
        rcases lt_or_eq_of_le (hF_re_le ζ hζ) with hlt | heq
        · exact hlt
        · exfalso
          have hopen : IsOpen (G '' Hplane) := hG_open Hplane Subset.rfl hH_open
          have hmem : G ζ ∈ G '' Hplane := mem_image_of_mem G hζ
          obtain ⟨ε, hε_pos, hball⟩ := Metric.isOpen_iff.mp hopen (G ζ) hmem
          let y : ℂ := G ζ - ((ε / 2 : ℝ) : ℂ)
          have hy_mem : y ∈ G '' Hplane := by
            apply hball
            rw [mem_ball, dist_eq_norm]
            have hsub : y - G ζ = -((ε / 2 : ℝ) : ℂ) := by dsimp [y]; ring
            rw [hsub, norm_neg, Complex.norm_real, Real.norm_of_nonneg (by positivity)]
            linarith
          rcases hy_mem with ⟨ζ', hζ', hy_eq⟩
          have hy_re_nonneg : 0 ≤ y.re := by
            rw [← hy_eq]
            dsimp only [G]
            have := hF_re_le ζ' hζ'
            simp only [Complex.sub_re]
            linarith
          have hy_re_neg : y.re < 0 := by
            dsimp only [y, G]
            simp only [Complex.sub_re, Complex.ofReal_re]
            linarith
          linarith
      intro ζ₀ hζ₀ R
      let ζ : ℕ → ℂ := fun n => F^[n] ζ₀
      have hζ_mem : ∀ n, ζ n ∈ Hplane := by
        intro n
        induction n with
        | zero => exact hζ₀
        | succ n ih =>
          dsimp only [ζ]
          rw [Function.iterate_succ_apply']
          exact hF_maps ih
      let x : ℕ → ℝ := fun n => (ζ n).re
      have hx_strict : StrictMono x := strictMono_nat_of_lt_succ fun n => by
        dsimp only [x, ζ]
        rw [Function.iterate_succ_apply']
        exact hF_re_lt (F^[n] ζ₀) (hζ_mem n)
      by_contra hnot
      rw [Filter.not_eventually] at hnot
      have hfreq : ∃ᶠ n in atTop, ζ n ∈ closedBall (0 : ℂ) (max R 0) := by
        refine hnot.mono fun n hn => ?_
        rw [mem_closedBall_zero_iff]
        exact le_trans (not_lt.mp hn) (le_max_left R 0)
      obtain ⟨ζ_star, _, φ, hφ_mono, hζφ_tendsto⟩ :=
        (isCompact_closedBall (0 : ℂ) (max R 0)).tendsto_subseq' hfreq
      have hxφ_tendsto : Tendsto (x ∘ φ) atTop (𝓝 ζ_star.re) :=
        (Complex.continuous_re.tendsto ζ_star).comp hζφ_tendsto
      have hζ_star_mem : ζ_star ∈ Hplane := by
        show 0 < ζ_star.re
        have hx0_pos : 0 < x 0 := hζ₀
        have hx0_le : x 0 ≤ ζ_star.re :=
          ge_of_tendsto hxφ_tendsto
            (Eventually.of_forall fun k => hx_strict.monotone (Nat.zero_le (φ k)))
        linarith
      have hx_tendsto : Tendsto x atTop (𝓝 ζ_star.re) :=
        tendsto_of_monotone_of_subseq hx_strict.monotone hφ_mono hxφ_tendsto
      have hφ1_atTop : Tendsto (fun k => φ k + 1) atTop atTop :=
        tendsto_atTop_atTop.mpr fun N => ⟨N, fun k hk => le_trans hk (Nat.le_succ_of_le (hφ_mono.id_le k))⟩
      have hlim1 : Tendsto (fun k => x (φ k + 1)) atTop (𝓝 ζ_star.re) :=
        hx_tendsto.comp hφ1_atTop
      have hF_cont : ContinuousAt F ζ_star :=
        hF_diff.continuousOn.continuousAt (hH_open.mem_nhds hζ_star_mem)
      have hlim2 : Tendsto (fun k => x (φ k + 1)) atTop (𝓝 (F ζ_star).re) := by
        have heq : (fun k => x (φ k + 1)) = fun k => (F (ζ (φ k))).re :=
          funext fun k => by dsimp only [x, ζ]; rw [Function.iterate_succ_apply']
        rw [heq]
        exact (Complex.continuous_re.tendsto (F ζ_star)).comp (hF_cont.tendsto.comp hζφ_tendsto)
      have hre_eq : (F ζ_star).re = ζ_star.re := tendsto_nhds_unique hlim2 hlim1
      exact (hF_re_lt ζ_star hζ_star_mem).ne' hre_eq
  -- Pointwise convergence f^[n] z → w for all z ∈ ball 0 1
  have hpointwise : ∀ z ∈ ball (0 : ℂ) 1, Tendsto (fun n => f^[n] z) atTop (𝓝 w) := by
    intro z hz
    rw [Metric.tendsto_nhds]
    intro ε hε
    have hCz : Cmap z ∈ Hplane := hC_maps hz
    filter_upwards [hF_norm_atTop (Cmap z) hCz (2 / ε + 1)] with n hn
    rw [dist_comm, dist_eq_norm, hw_sub_iter n z hz, norm_div, norm_mul, Complex.norm_ofNat,
      hw_norm, mul_one]
    have htri : ‖F^[n] (Cmap z)‖ ≤ ‖F^[n] (Cmap z) + 1‖ + 1 := by
      calc ‖F^[n] (Cmap z)‖ = ‖(F^[n] (Cmap z) + 1) - 1‖ := by ring_nf
        _ ≤ ‖F^[n] (Cmap z) + 1‖ + ‖(1 : ℂ)‖ := norm_sub_le _ _
        _ = ‖F^[n] (Cmap z) + 1‖ + 1 := by rw [norm_one]
    have hden_gt : 2 / ε < ‖F^[n] (Cmap z) + 1‖ := by linarith
    have h2ε_pos : 0 < 2 / ε := by positivity
    have hden_pos : 0 < ‖F^[n] (Cmap z) + 1‖ := lt_trans h2ε_pos hden_gt
    rw [div_lt_iff₀ hden_pos]
    have hmul := (div_lt_iff₀ hε).mp hden_gt
    linarith
  -- Differentiability of iterates f^[n]
  have hf_iter_diff : ∀ n, DifferentiableOn ℂ (f^[n]) (ball 0 1) := by
    intro n
    induction n with
    | zero => exact differentiableOn_id
    | succ n ih =>
      have heq : f^[n + 1] = f ∘ f^[n] := Function.iterate_succ' f n
      rw [heq]
      exact hf.comp ih (hf_iter_mem n)
  -- Upgrade to TendstoLocallyUniformlyOn via Schwarz-Pick equicontinuity
  refine ⟨w, hw_norm, Metric.tendstoLocallyUniformlyOn_iff.mpr ?_⟩
  intro ε hε x hx
  have hx_norm : ‖x‖ < 1 := mem_ball_zero_iff.mp hx
  have h1mx_pos : 0 < 1 - ‖x‖ := sub_pos.mpr hx_norm
  let L : ℝ := 2 / (1 - ‖x‖)
  have hL_pos : 0 < L := div_pos zero_lt_two h1mx_pos
  let δ : ℝ := ε / (2 * L)
  have hδ_pos : 0 < δ := div_pos hε (mul_pos zero_lt_two hL_pos)
  refine ⟨ball 0 1 ∩ ball x δ, inter_mem_nhdsWithin _ (ball_mem_nhds x hδ_pos), ?_⟩
  have hpt : ∀ᶠ n in atTop, dist (f^[n] x) w < ε / 2 :=
    (Metric.tendsto_nhds.mp (hpointwise x hx)) (ε / 2) (half_pos hε)
  filter_upwards [hpt] with n hn y ⟨hy_ball, hy_δ⟩
  have hy_norm : ‖y‖ < 1 := mem_ball_zero_iff.mp hy_ball
  have hfnx : ‖f^[n] x‖ < 1 := mem_ball_zero_iff.mp (hf_iter_mem n hx)
  have hfny : ‖f^[n] y‖ < 1 := mem_ball_zero_iff.mp (hf_iter_mem n hy_ball)
  have hlip : dist (f^[n] x) (f^[n] y) ≤ L * dist y x := by
    rw [dist_comm (f^[n] x), dist_eq_norm, dist_eq_norm]
    have h1 : ‖f^[n] y - f^[n] x‖ ≤ 2 * ‖moebius (f^[n] x) (f^[n] y)‖ :=
      norm_sub_le_two_mul_moebius hfny hfnx
    have h2 : ‖moebius (f^[n] x) (f^[n] y)‖ ≤ ‖moebius x y‖ :=
      schwarz_pick (hf_iter_diff n) (hf_iter_mem n) hx_norm hy_norm
    have hden_ge : 1 - ‖x‖ ≤ ‖1 - conj x * y‖ := by
      have htri : (1 : ℝ) ≤ ‖1 - conj x * y‖ + ‖conj x * y‖ := by
        calc (1 : ℝ) = ‖(1 : ℂ)‖ := norm_one.symm
          _ = ‖(1 - conj x * y) + conj x * y‖ := by ring_nf
          _ ≤ ‖1 - conj x * y‖ + ‖conj x * y‖ := norm_add_le _ _
      rw [norm_mul, Complex.norm_conj] at htri
      have hxy : ‖x‖ * ‖y‖ ≤ ‖x‖ := by nlinarith [norm_nonneg x]
      linarith
    have h3 : ‖moebius x y‖ ≤ ‖y - x‖ / (1 - ‖x‖) := by
      dsimp only [moebius]
      rw [norm_div]
      exact div_le_div_of_nonneg_left (norm_nonneg _) h1mx_pos hden_ge
    calc ‖f^[n] y - f^[n] x‖ ≤ 2 * ‖moebius x y‖ :=
          h1.trans (mul_le_mul_of_nonneg_left h2 zero_le_two)
      _ ≤ 2 * (‖y - x‖ / (1 - ‖x‖)) := mul_le_mul_of_nonneg_left h3 zero_le_two
      _ = L * ‖y - x‖ := by dsimp only [L]; ring
  have hyx_lt : dist y x < δ := mem_ball.mp hy_δ
  have hdy_lt : dist (f^[n] x) (f^[n] y) < ε / 2 := by
    calc dist (f^[n] x) (f^[n] y) ≤ L * dist y x := hlip
      _ < L * δ := mul_lt_mul_of_pos_left hyx_lt hL_pos
      _ = ε / 2 := by
        dsimp only [δ]
        field_simp [hL_pos.ne']
  calc dist w (f^[n] y) ≤ dist w (f^[n] x) + dist (f^[n] x) (f^[n] y) := dist_triangle _ _ _
    _ = dist (f^[n] x) w + dist (f^[n] x) (f^[n] y) := by rw [dist_comm w]
    _ < ε / 2 + ε / 2 := add_lt_add hn hdy_lt
    _ = ε := add_halves ε

end Problem7Aux

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  exact problem7_aux f hf hm hfix
