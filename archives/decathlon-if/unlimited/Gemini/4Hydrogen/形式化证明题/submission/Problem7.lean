import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.LocallyUniformLimit
import Mathlib.Analysis.Complex.OpenMapping
import Mathlib.Analysis.Analytic.IsolatedZeros
import Mathlib.Analysis.SpecificLimits.Basic
import Mathlib.Topology.UniformSpace.Ascoli
import Mathlib.Topology.UniformSpace.CompactConvergence
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity

open Metric Set Filter Complex
open scoped Topology ComplexConjugate UniformConvergence

private noncomputable def mobius (a z : ℂ) : ℂ :=
  (z - a) / (1 - conj a * z)

private lemma mobius_denom_ne_zero {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    1 - conj a * z ≠ 0 := by
  intro h
  have h1 : conj a * z = 1 := sub_eq_zero.mp h |>.symm
  have hnorm : ‖conj a * z‖ = 1 := by rw [h1, norm_one]
  rw [norm_mul, Complex.norm_conj] at hnorm
  have hlt : ‖a‖ * ‖z‖ < 1 := by nlinarith [norm_nonneg a, norm_nonneg z]
  linarith

private lemma normSq_one_sub_conj_mul_sub (a z : ℂ) :
    Complex.normSq (1 - conj a * z) - Complex.normSq (z - a) =
      (1 - Complex.normSq a) * (1 - Complex.normSq z) := by
  simp only [Complex.normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re,
    Complex.one_im, Complex.mul_re, Complex.mul_im, Complex.conj_re, Complex.conj_im]
  ring

private lemma mobius_norm_lt_one {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    ‖mobius a z‖ < 1 := by
  have ha2 : Complex.normSq a < 1 := by
    rw [Complex.normSq_eq_norm_sq]
    nlinarith [norm_nonneg a]
  have hz2 : Complex.normSq z < 1 := by
    rw [Complex.normSq_eq_norm_sq]
    nlinarith [norm_nonneg z]
  have hdiff : 0 < Complex.normSq (1 - conj a * z) - Complex.normSq (z - a) := by
    rw [normSq_one_sub_conj_mul_sub]
    exact mul_pos (sub_pos.mpr ha2) (sub_pos.mpr hz2)
  have hsq : ‖z - a‖ ^ 2 < ‖1 - conj a * z‖ ^ 2 := by
    rw [← Complex.normSq_eq_norm_sq, ← Complex.normSq_eq_norm_sq]
    linarith
  have hden : 0 < ‖1 - conj a * z‖ := norm_pos_iff.mpr (mobius_denom_ne_zero ha hz)
  have hlt : ‖z - a‖ < ‖1 - conj a * z‖ := by
    nlinarith [norm_nonneg (z - a), hden]
  rw [mobius, norm_div]
  exact (div_lt_one hden).mpr hlt

private lemma mobius_differentiableOn {a : ℂ} (ha : ‖a‖ < 1) :
    DifferentiableOn ℂ (mobius a) (ball 0 1) := by
  intro z hz
  have hden : 1 - conj a * z ≠ 0 := mobius_denom_ne_zero ha (mem_ball_zero_iff.mp hz)
  refine DifferentiableAt.differentiableWithinAt ?_
  exact (differentiableAt_id.sub (differentiableAt_const a)).div
    ((differentiableAt_const 1).sub ((differentiableAt_const (conj a)).mul differentiableAt_id)) hden

private lemma mobius_inv {a w : ℂ} (ha : ‖a‖ < 1) (hw : ‖w‖ < 1) :
    mobius a (mobius (-a) w) = w := by
  have ha' : ‖-a‖ < 1 := by simpa using ha
  have hden1 : 1 - conj (-a) * w ≠ 0 := mobius_denom_ne_zero ha' hw
  have hmw : ‖mobius (-a) w‖ < 1 := mobius_norm_lt_one ha' hw
  have hden2 : 1 - conj a * mobius (-a) w ≠ 0 := mobius_denom_ne_zero ha hmw
  have hnormSq : 1 - (Complex.normSq a : ℂ) ≠ 0 := by
    intro h
    have h1 : Complex.normSq a = 1 := by exact_mod_cast (sub_eq_zero.mp h).symm
    rw [Complex.normSq_eq_norm_sq] at h1
    nlinarith [norm_nonneg a]
  rw [mobius, mobius]
  have hca : conj (-a) = -conj a := map_neg conj a
  rw [hca]
  have h1 : 1 - -conj a * w ≠ 0 := by rwa [hca] at hden1
  have hconj : conj a * a = (Complex.normSq a : ℂ) := by
    rw [mul_comm]
    exact Complex.mul_conj a
  have h3 : 1 - -conj a * w - conj a * (w - -a) ≠ 0 := by
    have : 1 - -conj a * w - conj a * (w - -a) = 1 - (Complex.normSq a : ℂ) := by
      rw [← hconj]
      ring
    rwa [this]
  rw [div_sub' h1, ← mul_div_assoc, one_sub_div h1, div_div_div_cancel_right₀ h1, div_eq_iff h3]
  ring

private lemma schwarz_pick {f : ℂ → ℂ}
    (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    {a z : ℂ} (ha : a ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    ‖mobius (f a) (f z)‖ ≤ ‖mobius a z‖ := by
  have ha_norm : ‖a‖ < 1 := mem_ball_zero_iff.mp ha
  have hna_norm : ‖-a‖ < 1 := by simpa using ha_norm
  have hfa_norm : ‖f a‖ < 1 := mem_ball_zero_iff.mp (hm ha)
  let g : ℂ → ℂ := mobius (f a) ∘ f ∘ mobius (-a)
  have hg_diff : DifferentiableOn ℂ g (ball 0 1) := by
    have hm1 : MapsTo (mobius (-a)) (ball 0 1) (ball 0 1) := fun w hw =>
      mem_ball_zero_iff.mpr (mobius_norm_lt_one hna_norm (mem_ball_zero_iff.mp hw))
    have hm2 : MapsTo (f ∘ mobius (-a)) (ball 0 1) (ball 0 1) := hm.comp hm1
    exact (mobius_differentiableOn hfa_norm).comp
      (hf.comp (mobius_differentiableOn hna_norm) hm1) hm2
  have hg_maps : MapsTo g (ball 0 1) (closedBall 0 1) := by
    intro w hw
    have hw1 : mobius (-a) w ∈ ball 0 1 :=
      mem_ball_zero_iff.mpr (mobius_norm_lt_one hna_norm (mem_ball_zero_iff.mp hw))
    have hw2 : f (mobius (-a) w) ∈ ball 0 1 := hm hw1
    exact mem_closedBall_zero_iff.mpr
      (mobius_norm_lt_one hfa_norm (mem_ball_zero_iff.mp hw2)).le
  have hg0 : g 0 = 0 := by
    simp only [g, Function.comp_apply, mobius]
    simp
  have hmaz : ‖mobius a z‖ < 1 := mobius_norm_lt_one ha_norm (mem_ball_zero_iff.mp hz)
  have hsch := Complex.norm_le_norm_of_mapsTo_ball hg_diff hg_maps hg0 hmaz
  have hinv : mobius (-a) (mobius a z) = z := by
    simpa using mobius_inv hna_norm (mem_ball_zero_iff.mp hz)
  simpa [g, hinv] using hsch

private lemma pseudo_hyperbolic_contraction {r : ℝ} (hr0 : 0 ≤ r) (hr1 : r < 1)
    {w : ℂ} (hw : ‖w‖ ≤ 1) :
    (1 + r ^ 2) * ‖1 - w‖ ≤ 2 * ‖1 - (r ^ 2 : ℂ) * w‖ := by
  have hsq : ((1 + r ^ 2) * ‖1 - w‖) ^ 2 ≤ (2 * ‖1 - (r ^ 2 : ℂ) * w‖) ^ 2 := by
    have hid : 4 * Complex.normSq (1 - (r ^ 2 : ℂ) * w) -
        (1 + r ^ 2) ^ 2 * Complex.normSq (1 - w) =
        (1 - r ^ 2) * ((1 + 3 * r ^ 2) * (1 - Complex.normSq w) +
          2 * (1 - r ^ 2) * (1 + w.re)) := by
      simp only [Complex.normSq_apply, Complex.sub_re, Complex.sub_im, Complex.one_re,
        Complex.one_im, Complex.mul_re, Complex.mul_im]
      norm_cast
      ring
    have hw2 : Complex.normSq w ≤ 1 := by
      rw [Complex.normSq_eq_norm_sq]
      nlinarith [norm_nonneg w]
    have hre : -1 ≤ w.re := by
      have := Complex.abs_re_le_norm w
      linarith [abs_le.mp this]
    have h1 : 0 ≤ 1 - r ^ 2 := by nlinarith
    have h2 : 0 ≤ (1 + 3 * r ^ 2) * (1 - Complex.normSq w) :=
      mul_nonneg (by positivity) (sub_nonneg.mpr hw2)
    have h3 : 0 ≤ 2 * (1 - r ^ 2) * (1 + w.re) :=
      mul_nonneg (mul_nonneg (by norm_num) h1) (by linarith)
    have hnn : 0 ≤ 4 * Complex.normSq (1 - (r ^ 2 : ℂ) * w) -
        (1 + r ^ 2) ^ 2 * Complex.normSq (1 - w) := by
      rw [hid]
      exact mul_nonneg h1 (add_nonneg h2 h3)
    rw [mul_pow, mul_pow, ← Complex.normSq_eq_norm_sq, ← Complex.normSq_eq_norm_sq]
    linarith
  nlinarith [norm_nonneg (1 - w), norm_nonneg (1 - (r ^ 2 : ℂ) * w)]

private lemma mobius_mul_real_le {r : ℝ} (hr0 : 0 ≤ r) (hr1 : r < 1)
    {u v : ℂ} (hu : ‖u‖ < 1) (hv : ‖v‖ < 1) :
    ‖mobius ((r : ℂ) * v) ((r : ℂ) * u)‖ ≤ (2 * r / (1 + r ^ 2)) * ‖mobius v u‖ := by
  have hr_abs : ‖(r : ℂ)‖ = r := by simp [abs_of_nonneg hr0]
  have hru : ‖(r : ℂ) * u‖ < 1 := by
    rw [norm_mul, hr_abs]
    nlinarith [norm_nonneg u]
  have hrv : ‖(r : ℂ) * v‖ < 1 := by
    rw [norm_mul, hr_abs]
    nlinarith [norm_nonneg v]
  have hden1 : 0 < ‖1 - conj v * u‖ := norm_pos_iff.mpr (mobius_denom_ne_zero hv hu)
  have hden2 : 0 < ‖1 - conj ((r : ℂ) * v) * ((r : ℂ) * u)‖ :=
    norm_pos_iff.mpr (mobius_denom_ne_zero hrv hru)
  have hw : ‖conj v * u‖ ≤ 1 := by
    rw [norm_mul, Complex.norm_conj]
    nlinarith [norm_nonneg u, norm_nonneg v]
  have hcontr := pseudo_hyperbolic_contraction hr0 hr1 hw
  have hconj_eq : 1 - conj ((r : ℂ) * v) * ((r : ℂ) * u) = 1 - (r ^ 2 : ℂ) * (conj v * u) := by
    rw [map_mul, Complex.conj_ofReal]
    ring
  rw [← hconj_eq] at hcontr
  have hpos1 : 0 < 1 + r ^ 2 := by positivity
  have hinv_le : 1 / ‖1 - conj ((r : ℂ) * v) * ((r : ℂ) * u)‖ ≤
      (2 / (1 + r ^ 2)) / ‖1 - conj v * u‖ := by
    rw [div_le_div_iff₀ hden2 hden1, one_mul, div_mul_eq_mul_div, le_div_iff₀ hpos1]
    linarith
  calc ‖mobius ((r : ℂ) * v) ((r : ℂ) * u)‖
      = ‖(r : ℂ) * u - (r : ℂ) * v‖ / ‖1 - conj ((r : ℂ) * v) * ((r : ℂ) * u)‖ := by
          rw [mobius, norm_div]
    _ = r * ‖u - v‖ * (1 / ‖1 - conj ((r : ℂ) * v) * ((r : ℂ) * u)‖) := by
          rw [← mul_sub, norm_mul, hr_abs, div_eq_mul_one_div]
    _ ≤ r * ‖u - v‖ * ((2 / (1 + r ^ 2)) / ‖1 - conj v * u‖) := by
          gcongr
    _ = (2 * r / (1 + r ^ 2)) * ‖mobius v u‖ := by
          rw [mobius, norm_div]
          ring

private lemma exists_fixedPoint_mul {f : ℂ → ℂ}
    (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1) :
    ∃ z ∈ ball (0 : ℂ) 1, (r : ℂ) * f z = z := by
  let fr : ℂ → ℂ := fun z => (r : ℂ) * f z
  let seq : ℕ → ℂ := fun n => fr^[n] 0
  have hseq_norm : ∀ n, ‖seq n‖ ≤ r := by
    intro n
    induction n with
    | zero => simpa [seq] using hr0.le
    | succ n ih =>
      rw [show seq (n + 1) = fr (seq n) from Function.iterate_succ_apply' fr n 0]
      have hmem : seq n ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (ih.trans_lt hr1)
      have hfmem : ‖f (seq n)‖ < 1 := mem_ball_zero_iff.mp (hm hmem)
      dsimp only [fr]
      rw [norm_mul, Complex.norm_of_nonneg hr0.le]
      nlinarith
  have hseq_mem : ∀ n, seq n ∈ ball (0 : ℂ) 1 := fun n =>
    mem_ball_zero_iff.mpr ((hseq_norm n).trans_lt hr1)
  let c : ℝ := 2 * r / (1 + r ^ 2)
  have hc0 : 0 ≤ c := by positivity
  have hc1 : c < 1 := by
    dsimp only [c]
    rw [div_lt_one (by positivity)]
    nlinarith
  have hmob_le : ∀ n, ‖mobius (seq n) (seq (n + 1))‖ ≤ c ^ n * ‖mobius (seq 0) (seq 1)‖ := by
    intro n
    induction n with
    | zero => simp
    | succ n ih =>
      have hstep : ‖mobius (seq (n + 1)) (seq (n + 2))‖ ≤ c * ‖mobius (seq n) (seq (n + 1))‖ := by
        have h1 : seq (n + 1) = (r : ℂ) * f (seq n) :=
          Function.iterate_succ_apply' fr n 0
        have h2 : seq (n + 2) = (r : ℂ) * f (seq (n + 1)) :=
          Function.iterate_succ_apply' fr (n + 1) 0
        have hf1 : ‖f (seq n)‖ < 1 := mem_ball_zero_iff.mp (hm (hseq_mem n))
        have hf2 : ‖f (seq (n + 1))‖ < 1 := mem_ball_zero_iff.mp (hm (hseq_mem (n + 1)))
        calc ‖mobius (seq (n + 1)) (seq (n + 2))‖
            = ‖mobius ((r : ℂ) * f (seq n)) ((r : ℂ) * f (seq (n + 1)))‖ :=
              congrArg norm (congrArg₂ mobius h1 h2)
          _ ≤ c * ‖mobius (f (seq n)) (f (seq (n + 1)))‖ :=
              mobius_mul_real_le hr0.le hr1 hf2 hf1
          _ ≤ c * ‖mobius (seq n) (seq (n + 1))‖ := by
              gcongr
              exact schwarz_pick hf hm (hseq_mem n) (hseq_mem (n + 1))
      calc ‖mobius (seq (n + 1)) (seq (n + 2))‖
          ≤ c * ‖mobius (seq n) (seq (n + 1))‖ := hstep
        _ ≤ c * (c ^ n * ‖mobius (seq 0) (seq 1)‖) := by gcongr
        _ = c ^ (n + 1) * ‖mobius (seq 0) (seq 1)‖ := by rw [pow_succ']; ring
  have hdist_le : ∀ n, dist (seq n) (seq (n + 1)) ≤ (2 * ‖mobius (seq 0) (seq 1)‖) * c ^ n := by
    intro n
    have ha : ‖seq n‖ < 1 := (hseq_norm n).trans_lt hr1
    have hb : ‖seq (n + 1)‖ < 1 := (hseq_norm (n + 1)).trans_lt hr1
    have hden_ne : 1 - conj (seq n) * seq (n + 1) ≠ 0 := mobius_denom_ne_zero ha hb
    have hden_le : ‖1 - conj (seq n) * seq (n + 1)‖ ≤ 2 := by
      calc ‖1 - conj (seq n) * seq (n + 1)‖
          ≤ ‖(1 : ℂ)‖ + ‖conj (seq n) * seq (n + 1)‖ := norm_sub_le _ _
        _ = 1 + ‖seq n‖ * ‖seq (n + 1)‖ := by rw [norm_one, norm_mul, Complex.norm_conj]
        _ ≤ 2 := by nlinarith [norm_nonneg (seq n), norm_nonneg (seq (n + 1))]
    have hdiff : ‖seq (n + 1) - seq n‖ =
        ‖1 - conj (seq n) * seq (n + 1)‖ * ‖mobius (seq n) (seq (n + 1))‖ := by
      rw [mobius, norm_div, mul_div_cancel₀ _ (norm_ne_zero_iff.mpr hden_ne)]
    rw [dist_eq_norm, norm_sub_rev, hdiff]
    calc ‖1 - conj (seq n) * seq (n + 1)‖ * ‖mobius (seq n) (seq (n + 1))‖
        ≤ 2 * (c ^ n * ‖mobius (seq 0) (seq 1)‖) := mul_le_mul hden_le (hmob_le n) (norm_nonneg _) (by norm_num)
      _ = (2 * ‖mobius (seq 0) (seq 1)‖) * c ^ n := by ring
  have hcauchy : CauchySeq seq := cauchySeq_of_le_geometric c (2 * ‖mobius (seq 0) (seq 1)‖) hc1 hdist_le
  obtain ⟨z, hz_lim⟩ := cauchySeq_tendsto_of_complete hcauchy
  have hz_norm : ‖z‖ ≤ r := le_of_tendsto (continuous_norm.continuousAt.tendsto.comp hz_lim)
    (Eventually.of_forall hseq_norm)
  have hz_mem : z ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hz_norm.trans_lt hr1)
  have hfr_cont : ContinuousAt fr z :=
    continuousAt_const.mul (hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hz_mem))
  have hlim1 : Tendsto (fun n => fr (seq n)) atTop (𝓝 (fr z)) := hfr_cont.tendsto.comp hz_lim
  have hlim2 : Tendsto (fun n => seq (n + 1)) atTop (𝓝 z) := hz_lim.comp (tendsto_add_atTop_nat 1)
  have heq : fr z = z := tendsto_nhds_unique hlim1 (by
    simpa only [seq, Function.iterate_succ_apply'] using hlim2)
  exact ⟨z, hz_mem, heq⟩

private noncomputable def horocycleVal (w z : ℂ) : ℝ :=
  Complex.normSq (1 - conj w * z) / (1 - Complex.normSq z)

private lemma wolff_lemma {f : ℂ → ℂ}
    (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1))
    (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z ∈ ball (0 : ℂ) 1, horocycleVal w (f z) ≤ horocycleVal w z := by
  let r : ℕ → ℝ := fun k => 1 - 1 / ((k : ℝ) + 2)
  have hr0 : ∀ k, 0 < r k := fun k => by
    dsimp only [r]
    have : (1 : ℝ) / ((k : ℝ) + 2) ≤ 1 / 2 := by
      gcongr
      linarith
    linarith
  have hr1 : ∀ k, r k < 1 := fun k => by
    dsimp only [r]
    have : (0 : ℝ) < 1 / ((k : ℝ) + 2) := by positivity
    linarith
  have hr_lim : Tendsto r atTop (𝓝 1) := by
    have hinv : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 2)) atTop (𝓝 0) :=
      tendsto_const_nhds.div_atTop (tendsto_natCast_atTop_atTop.atTop_add tendsto_const_nhds)
    simpa [r] using tendsto_const_nhds.sub hinv
  choose z_seq hz_mem hz_fix using fun k => exists_fixedPoint_mul hf hm (hr0 k) (hr1 k)
  have hmem_cb : ∀ k, z_seq k ∈ closedBall (0 : ℂ) 1 := fun k =>
    ball_subset_closedBall (hz_mem k)
  obtain ⟨w, hw_cb, σ, hσ_mono, hw_lim⟩ :=
    (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq hmem_cb
  have hw_norm : ‖w‖ = 1 := by
    have hle : ‖w‖ ≤ 1 := mem_closedBall_zero_iff.mp hw_cb
    refine le_antisymm hle (le_of_not_gt fun hlt => ?_)
    have hw_ball : w ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr hlt
    have hf_cont : ContinuousAt f w := hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hw_ball)
    have hlim_r : Tendsto (fun k => ((r (σ k) : ℂ))) atTop (𝓝 1) :=
      Complex.continuous_ofReal.continuousAt.tendsto.comp (hr_lim.comp hσ_mono.tendsto_atTop)
    have hlim_lhs : Tendsto (fun k => (r (σ k) : ℂ) * f (z_seq (σ k))) atTop (𝓝 (1 * f w)) :=
      hlim_r.mul (hf_cont.tendsto.comp hw_lim)
    have hlim_rhs : Tendsto (fun k => z_seq (σ k)) atTop (𝓝 w) := hw_lim
    have heq : 1 * f w = w := tendsto_nhds_unique hlim_lhs (by
      simpa only [hz_fix] using hlim_rhs)
    rw [one_mul] at heq
    exact hfix w hw_ball heq
  refine ⟨w, hw_norm, fun z hz => ?_⟩
  have hz_ineq : ∀ k, horocycleVal (f (z_seq k)) (f z) ≤ horocycleVal (z_seq k) z := by
    intro k
    have hzk_ne : z_seq k ≠ 0 := by
      intro h0
      have hfix0 := hz_fix k
      rw [h0] at hfix0
      exact hfix 0 (mem_ball_self zero_lt_one)
        ((mul_eq_zero.mp hfix0).resolve_left (Complex.ofReal_ne_zero.mpr (hr0 k).ne'))
    have hzk_norm : 0 < ‖z_seq k‖ := norm_pos_iff.mpr hzk_ne
    have hfzk_eq : f (z_seq k) = ((r k : ℂ)⁻¹) * z_seq k := by
      have hrc : (r k : ℂ) ≠ 0 := Complex.ofReal_ne_zero.mpr (hr0 k).ne'
      calc f (z_seq k) = (r k : ℂ)⁻¹ * ((r k : ℂ) * f (z_seq k)) := by
            rw [← mul_assoc, inv_mul_cancel₀ hrc, one_mul]
        _ = (r k : ℂ)⁻¹ * z_seq k := by rw [hz_fix k]
    have hnorm_lt : ‖z_seq k‖ < ‖f (z_seq k)‖ := by
      rw [hfzk_eq, norm_mul, norm_inv, Complex.norm_of_nonneg (hr0 k).le]
      exact (lt_inv_mul_iff₀ (hr0 k)).mpr (mul_lt_of_lt_one_left hzk_norm (hr1 k))
    have hns_lt : Complex.normSq (z_seq k) < Complex.normSq (f (z_seq k)) := by
      rw [Complex.normSq_eq_norm_sq, Complex.normSq_eq_norm_sq]
      nlinarith [norm_nonneg (z_seq k), norm_nonneg (f (z_seq k))]
    have hsp := schwarz_pick hf hm (hz_mem k) hz
    have hsp_sq : ‖mobius (f (z_seq k)) (f z)‖ ^ 2 ≤ ‖mobius (z_seq k) z‖ ^ 2 := by
      nlinarith [norm_nonneg (mobius (f (z_seq k)) (f z)), norm_nonneg (mobius (z_seq k) z)]
    have hone_sub : ∀ a u : ℂ, ‖a‖ < 1 → ‖u‖ < 1 →
        1 - ‖mobius a u‖ ^ 2 =
          (1 - Complex.normSq a) * (1 - Complex.normSq u) / Complex.normSq (1 - conj a * u) := by
      intro a u ha hu
      have hden : Complex.normSq (1 - conj a * u) ≠ 0 := by
        rw [Complex.normSq_eq_norm_sq]
        exact pow_ne_zero 2 (norm_ne_zero_iff.mpr (mobius_denom_ne_zero ha hu))
      rw [mobius, norm_div, div_pow, ← Complex.normSq_eq_norm_sq, ← Complex.normSq_eq_norm_sq,
        one_sub_div hden, normSq_one_sub_conj_mul_sub]
    have h1 := hone_sub (f (z_seq k)) (f z) (mem_ball_zero_iff.mp (hm (hz_mem k)))
      (mem_ball_zero_iff.mp (hm hz))
    have h2 := hone_sub (z_seq k) z (mem_ball_zero_iff.mp (hz_mem k)) (mem_ball_zero_iff.mp hz)
    have hge : (1 - Complex.normSq (z_seq k)) * (1 - Complex.normSq z) /
          Complex.normSq (1 - conj (z_seq k) * z) ≤
        (1 - Complex.normSq (f (z_seq k))) * (1 - Complex.normSq (f z)) /
          Complex.normSq (1 - conj (f (z_seq k)) * f z) := by
      linarith
    have hpos_fzk : 0 < 1 - Complex.normSq (f (z_seq k)) := by
      rw [Complex.normSq_eq_norm_sq]
      have := mem_ball_zero_iff.mp (hm (hz_mem k))
      nlinarith [norm_nonneg (f (z_seq k))]
    have hpos_zk : 0 < 1 - Complex.normSq (z_seq k) := by
      rw [Complex.normSq_eq_norm_sq]
      have := mem_ball_zero_iff.mp (hz_mem k)
      nlinarith [norm_nonneg (z_seq k)]
    have hpos_fz : 0 < 1 - Complex.normSq (f z) := by
      rw [Complex.normSq_eq_norm_sq]
      have := mem_ball_zero_iff.mp (hm hz)
      nlinarith [norm_nonneg (f z)]
    have hpos_z : 0 < 1 - Complex.normSq z := by
      rw [Complex.normSq_eq_norm_sq]
      have := mem_ball_zero_iff.mp hz
      nlinarith [norm_nonneg z]
    have hpos_df : 0 < Complex.normSq (1 - conj (f (z_seq k)) * f z) := by
      rw [Complex.normSq_pos]
      exact mobius_denom_ne_zero (mem_ball_zero_iff.mp (hm (hz_mem k))) (mem_ball_zero_iff.mp (hm hz))
    have hpos_dz : 0 < Complex.normSq (1 - conj (z_seq k) * z) := by
      rw [Complex.normSq_pos]
      exact mobius_denom_ne_zero (mem_ball_zero_iff.mp (hz_mem k)) (mem_ball_zero_iff.mp hz)
    have hge2 : (1 - Complex.normSq (z_seq k)) / horocycleVal (z_seq k) z ≤
        (1 - Complex.normSq (f (z_seq k))) / horocycleVal (f (z_seq k)) (f z) := by
      simpa [horocycleVal, div_div_eq_mul_div, mul_comm] using hge
    have hge3 : (1 - Complex.normSq (z_seq k)) / horocycleVal (z_seq k) z ≤
        (1 - Complex.normSq (z_seq k)) / horocycleVal (f (z_seq k)) (f z) := by
      have hle_num : 1 - Complex.normSq (f (z_seq k)) ≤ 1 - Complex.normSq (z_seq k) := by linarith
      have hpos_hfz : 0 < horocycleVal (f (z_seq k)) (f z) := div_pos hpos_df hpos_fz
      exact hge2.trans (div_le_div_of_nonneg_right hle_num hpos_hfz.le)
    have hpos_hz : 0 < horocycleVal (z_seq k) z := div_pos hpos_dz hpos_z
    have hpos_hfz : 0 < horocycleVal (f (z_seq k)) (f z) := div_pos hpos_df hpos_fz
    rw [div_le_div_iff₀ hpos_hz hpos_hfz] at hge3
    exact le_of_mul_le_mul_left hge3 hpos_zk
  have hfzk_lim : Tendsto (fun k => f (z_seq (σ k))) atTop (𝓝 w) := by
    have heq : ∀ k, f (z_seq (σ k)) = ((r (σ k) : ℂ)⁻¹) * z_seq (σ k) := by
      intro k
      have hrc : (r (σ k) : ℂ) ≠ 0 := Complex.ofReal_ne_zero.mpr (hr0 (σ k)).ne'
      calc f (z_seq (σ k)) = (r (σ k) : ℂ)⁻¹ * ((r (σ k) : ℂ) * f (z_seq (σ k))) := by
            rw [← mul_assoc, inv_mul_cancel₀ hrc, one_mul]
        _ = (r (σ k) : ℂ)⁻¹ * z_seq (σ k) := by rw [hz_fix (σ k)]
    simp_rw [heq]
    have hlim_r : Tendsto (fun k => ((r (σ k) : ℂ)⁻¹)) atTop (𝓝 1) := by
      have h1 : Tendsto (fun k => (r (σ k) : ℂ)) atTop (𝓝 1) :=
        Complex.continuous_ofReal.continuousAt.tendsto.comp (hr_lim.comp hσ_mono.tendsto_atTop)
      simpa using h1.inv₀ one_ne_zero
    simpa using hlim_r.mul hw_lim
  have hcont_H : ∀ y ∈ ball (0 : ℂ) 1,
      Continuous (fun u : ℂ => horocycleVal u y) := fun y _ => by
    unfold horocycleVal
    exact (Complex.continuous_normSq.comp
      (continuous_const.sub (Complex.continuous_conj.mul continuous_const))).div_const _
  have hlim_lhs : Tendsto (fun k => horocycleVal (f (z_seq (σ k))) (f z)) atTop
      (𝓝 (horocycleVal w (f z))) :=
    (hcont_H (f z) (hm hz)).continuousAt.tendsto.comp hfzk_lim
  have hlim_rhs : Tendsto (fun k => horocycleVal (z_seq (σ k)) z) atTop
      (𝓝 (horocycleVal w z)) :=
    (hcont_H z hz).continuousAt.tendsto.comp hw_lim
  exact le_of_tendsto_of_tendsto hlim_lhs hlim_rhs (Eventually.of_forall fun k => hz_ineq (σ k))

private lemma iterate_differentiableOn {f : ℂ → ℂ}
    (hf : DifferentiableOn ℂ f (ball 0 1)) (hm : MapsTo f (ball 0 1) (ball 0 1)) :
    ∀ n : ℕ, DifferentiableOn ℂ (f^[n]) (ball 0 1) ∧ MapsTo (f^[n]) (ball 0 1) (ball 0 1) := by
  intro n
  induction n with
  | zero => exact ⟨differentiableOn_id, mapsTo_id _⟩
  | succ n ih =>
    rw [Function.iterate_succ']
    exact ⟨hf.comp ih.1 ih.2, hm.comp ih.2⟩

private lemma horocycleVal_nonneg {w z : ℂ} (hz : z ∈ ball (0 : ℂ) 1) :
    0 ≤ horocycleVal w z := by
  unfold horocycleVal
  have hden : 0 < 1 - Complex.normSq z := by
    rw [Complex.normSq_eq_norm_sq]
    have := mem_ball_zero_iff.mp hz
    nlinarith [norm_nonneg z]
  exact div_nonneg (Complex.normSq_nonneg _) hden.le

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  classical
  obtain ⟨w, hw_norm, hw_horo⟩ := wolff_lemma hf hm hfix
  refine ⟨w, hw_norm, ?_⟩
  let D := ↥(ball (0 : ℂ) 1)
  let 𝔖 : Set (Set D) := {K | IsCompact K}
  let G : ℕ → (D →ᵤ[𝔖] ℂ) := fun n => UniformOnFun.ofFun 𝔖 (fun z : D => f^[n] z.1)
  have hG_compact : IsCompact (closure (Set.range G)) := by
    refine ArzelaAscoli.isCompact_closure_of_isClosedEmbedding
      (𝔖 := 𝔖) (F := UniformOnFun.toFun 𝔖) (fun _ hK => hK) Topology.IsClosedEmbedding.id ?_ ?_
    · intro K hK
      by_cases hKne : K.Nonempty
      · have hK_img : IsCompact (Subtype.val '' K) := hK.image continuous_subtype_val
        obtain ⟨z₀, hz₀_mem, hz₀_max⟩ :=
          hK_img.exists_isMaxOn (hKne.image Subtype.val) continuous_norm.continuousOn
        let r := ‖z₀‖
        have hr_nn : 0 ≤ r := norm_nonneg _
        have hr_lt : r < 1 := by
          rcases hz₀_mem with ⟨d₀, _, rfl⟩
          exact mem_ball_zero_iff.mp d₀.2
        intro ⟨y, hy⟩ hyK U hU
        rcases Metric.mem_uniformity_dist.mp hU with ⟨ε, hε, hεU⟩
        rw [Filter.Eventually, Metric.mem_nhdsWithin_iff]
        have hy_norm : ‖y‖ ≤ r := hz₀_max (mem_image_of_mem Subtype.val hyK)
        refine ⟨min ((1 - r) / 2) (ε * (1 - r) / 4), by positivity, ?_⟩
        rintro ⟨z, hz⟩ ⟨hz_dist, _⟩ ⟨_, n, rfl⟩
        apply hεU
        have hball_sub : ball y (1 - r) ⊆ ball 0 1 := by
          intro u hu
          rw [mem_ball_zero_iff]
          have huy : ‖u - y‖ < 1 - r := by simpa [mem_ball, dist_eq_norm] using hu
          calc ‖u‖ = ‖(u - y) + y‖ := by ring_nf
            _ ≤ ‖u - y‖ + ‖y‖ := norm_add_le _ _
            _ < (1 - r) + r := by linarith
            _ = 1 := by ring
        have hiter := iterate_differentiableOn hf hm n
        have hmaps : MapsTo (f^[n]) (ball y (1 - r)) (closedBall (f^[n] y) 2) := by
          intro u hu
          rw [mem_closedBall, dist_eq_norm]
          have hu1 : ‖f^[n] u‖ < 1 := mem_ball_zero_iff.mp (hiter.2 (hball_sub hu))
          have hy1 : ‖f^[n] y‖ < 1 := mem_ball_zero_iff.mp (hiter.2 hy)
          calc ‖f^[n] u - f^[n] y‖ ≤ ‖f^[n] u‖ + ‖f^[n] y‖ := norm_sub_le _ _
            _ ≤ 2 := by linarith
        rw [mem_ball, Subtype.dist_eq] at hz_dist
        have hz_in : z ∈ ball y (1 - r) := by
          rw [mem_ball]
          exact hz_dist.trans_le ((min_le_left _ _).trans (by linarith))
        have hsch := Complex.dist_le_div_mul_dist_of_mapsTo_ball
          (hiter.1.mono hball_sub) hmaps hz_in
        have hdyz : dist z y < ε * (1 - r) / 4 :=
          hz_dist.trans_le (min_le_right _ _)
        have h1mr : 0 < 1 - r := sub_pos.mpr hr_lt
        calc dist (f^[n] y) (f^[n] z) = dist (f^[n] z) (f^[n] y) := dist_comm _ _
          _ ≤ 2 / (1 - r) * dist z y := hsch
          _ < 2 / (1 - r) * (ε * (1 - r) / 4) := by gcongr
          _ = ε / 2 := by field_simp; ring
          _ < ε := half_lt_self hε
      · rw [not_nonempty_iff_eq_empty] at hKne
        subst hKne
        intro x hx
        exact False.elim hx
    · intro K _ x _
      refine ⟨closedBall (0 : ℂ) 1, isCompact_closedBall 0 1, ?_⟩
      rintro _ ⟨n, rfl⟩
      exact ball_subset_closedBall ((iterate_differentiableOn hf hm n).2 x.2)
  let w₀ : D →ᵤ[𝔖] ℂ := UniformOnFun.ofFun 𝔖 (fun _ : D => w)
  have hG_tendsto : Tendsto G atTop (𝓝 w₀) := by
    rw [tendsto_iff_ultrafilter]
    intro u hu
    have hmem : closure (Set.range G) ∈ (u.map G : Filter (D →ᵤ[𝔖] ℂ)) :=
      mem_map.mpr (Eventually.of_forall fun n => subset_closure ⟨n, rfl⟩)
    obtain ⟨φ, _, hφ_lim⟩ := hG_compact.ultrafilter_le_nhds' (u.map G) hmem
    have hφ_tend : Tendsto G (u : Filter ℕ) (𝓝 φ) := hφ_lim
    let φ_c : ℂ → ℂ := fun z => if hz : z ∈ ball (0 : ℂ) 1 then (UniformOnFun.toFun 𝔖 φ) ⟨z, hz⟩ else 0
    have hloc_u : TendstoLocallyUniformlyOn (fun n => f^[n]) φ_c (u : Filter ℕ) (ball 0 1) := by
      have hunif_D : ∀ K : Set D, IsCompact K →
          TendstoUniformlyOn (fun n (z : D) => f^[n] z.1) (UniformOnFun.toFun 𝔖 φ) (u : Filter ℕ) K :=
        (UniformOnFun.tendsto_iff_tendstoUniformlyOn).mp hφ_tend
      have hloc_ball : ∀ K ⊆ ball (0 : ℂ) 1, IsCompact K →
          TendstoUniformlyOn (fun n => f^[n]) φ_c (u : Filter ℕ) K := by
        intro K hKsub hKcomp
        let K_D : Set D := ((↑) : D → ℂ) ⁻¹' K
        have hK_D_comp : IsCompact K_D := by
          rw [Topology.IsEmbedding.subtypeVal.isInducing.isCompact_iff, Subtype.image_preimage_coe,
            inter_eq_right.mpr hKsub]
          exact hKcomp
        have hu_KD := hunif_D K_D hK_D_comp
        rw [Metric.tendstoUniformlyOn_iff] at hu_KD ⊢
        intro ε hε
        filter_upwards [hu_KD ε hε] with n hn z hz
        have hzD : z ∈ ball (0 : ℂ) 1 := hKsub hz
        have hev : dist (UniformOnFun.toFun 𝔖 φ ⟨z, hzD⟩) (f^[n] z) < ε := hn ⟨z, hzD⟩ hz
        have hφ_eq_pt : φ_c z = UniformOnFun.toFun 𝔖 φ ⟨z, hzD⟩ := by
          dsimp only [φ_c]; split_ifs; rfl
        rwa [hφ_eq_pt]
      rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
      exact hloc_ball
    have hφ_diff : DifferentiableOn ℂ φ_c (ball 0 1) :=
      hloc_u.differentiableOn (Eventually.of_forall fun n => (iterate_differentiableOn hf hm n).1) isOpen_ball
    have hφ_le_one : ∀ z ∈ ball (0 : ℂ) 1, ‖φ_c z‖ ≤ 1 := by
      intro z hz
      have hpt : Tendsto (fun n => f^[n] z) (u : Filter ℕ) (𝓝 (φ_c z)) := hloc_u.tendsto_at hz
      have hnorm : Tendsto (fun n => ‖f^[n] z‖) (u : Filter ℕ) (𝓝 ‖φ_c z‖) :=
        continuous_norm.continuousAt.tendsto.comp hpt
      exact le_of_tendsto hnorm (Eventually.of_forall fun n =>
        (mem_ball_zero_iff.mp ((iterate_differentiableOn hf hm n).2 hz)).le)
    have hφ_eq_w : ∀ z ∈ ball (0 : ℂ) 1, φ_c z = w := by
      by_cases hex_max : ∃ z₀ ∈ ball (0 : ℂ) 1, ‖φ_c z₀‖ = 1
      · obtain ⟨z₀, hz₀_mem, hz₀_norm⟩ := hex_max
        have hmax : IsMaxOn (norm ∘ φ_c) (ball 0 1) z₀ := fun z hz => by
          simpa [hz₀_norm] using hφ_le_one z hz
        have hconst := Complex.eqOn_of_isPreconnected_of_isMaxOn_norm
          (convex_ball 0 1).isPreconnected isOpen_ball hφ_diff hz₀_mem hmax
        set c := φ_c z₀
        have hc_norm : ‖c‖ = 1 := hz₀_norm
        have hc0 : φ_c 0 = c := hconst (mem_ball_self zero_lt_one)
        have hH_le : ∀ n, Complex.normSq (1 - conj w * f^[n] 0) ≤ 1 - Complex.normSq (f^[n] 0) := by
          intro n
          have hiter_horo : horocycleVal w (f^[n] 0) ≤ horocycleVal w 0 := by
            induction n with
            | zero => rfl
            | succ n ih =>
              rw [Function.iterate_succ_apply']
              exact (hw_horo _ ((iterate_differentiableOn hf hm n).2 (by simp : (0 : ℂ) ∈ ball 0 1))).trans ih
          have h0_val : horocycleVal w 0 = 1 := by simp [horocycleVal]
          rw [h0_val] at hiter_horo
          have hden : 0 < 1 - Complex.normSq (f^[n] 0) := by
            rw [Complex.normSq_eq_norm_sq]
            have := mem_ball_zero_iff.mp ((iterate_differentiableOn hf hm n).2 (by simp : (0 : ℂ) ∈ ball 0 1))
            nlinarith [norm_nonneg (f^[n] 0)]
          exact (div_le_one hden).mp hiter_horo
        have hpt0 : Tendsto (fun n => f^[n] 0) (u : Filter ℕ) (𝓝 c) := by
          rw [← hc0]
          exact hloc_u.tendsto_at (by simp : (0 : ℂ) ∈ ball 0 1)
        have hlim_lhs : Tendsto (fun n => Complex.normSq (1 - conj w * f^[n] 0)) (u : Filter ℕ)
            (𝓝 (Complex.normSq (1 - conj w * c))) :=
          (Complex.continuous_normSq.comp (continuous_const.sub (continuous_const.mul continuous_id))).continuousAt.tendsto.comp hpt0
        have hlim_rhs : Tendsto (fun n => 1 - Complex.normSq (f^[n] 0)) (u : Filter ℕ)
            (𝓝 (1 - Complex.normSq c)) :=
          (continuous_const.sub Complex.continuous_normSq).continuousAt.tendsto.comp hpt0
        have hle_lim : Complex.normSq (1 - conj w * c) ≤ 1 - Complex.normSq c :=
          le_of_tendsto_of_tendsto hlim_lhs hlim_rhs (Eventually.of_forall hH_le)
        have hnc : Complex.normSq c = 1 := by
          rw [Complex.normSq_eq_norm_sq, hc_norm, one_pow]
        rw [hnc, sub_self] at hle_lim
        have hns0 : Complex.normSq (1 - conj w * c) = 0 :=
          le_antisymm hle_lim (Complex.normSq_nonneg _)
        have hmul1 : conj w * c = 1 :=
          (sub_eq_zero.mp (Complex.normSq_eq_zero.mp hns0)).symm
        have hwc : c = w := by
          have hwn : w * conj w = 1 := by
            have := Complex.mul_conj w
            rwa [Complex.normSq_eq_norm_sq, hw_norm, one_pow, Complex.ofReal_one] at this
          calc c = (w * conj w) * c := by rw [hwn, one_mul]
            _ = w * (conj w * c) := by rw [mul_assoc]
            _ = w := by rw [hmul1, mul_one]
        intro z hz
        simpa [hwc] using hconst hz
      · exfalso
        push Not at hex_max
        have hφ_lt : ∀ z ∈ ball (0 : ℂ) 1, ‖φ_c z‖ < 1 := fun z hz =>
          lt_of_le_of_ne (hφ_le_one z hz) (hex_max z hz)
        by_cases hconst : ∀ z ∈ ball (0 : ℂ) 1, φ_c z = φ_c 0
        · set ζ₀ := φ_c 0
          have hζ₀ : ζ₀ ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hφ_lt 0 (by simp))
          have hpt0 : Tendsto (fun n => f^[n] 0) (u : Filter ℕ) (𝓝 ζ₀) := hloc_u.tendsto_at (by simp)
          have hptf0 : Tendsto (fun n => f^[n] (f 0)) (u : Filter ℕ) (𝓝 (φ_c (f 0))) :=
            hloc_u.tendsto_at (hm (by simp))
          rw [hconst (f 0) (hm (by simp))] at hptf0
          have hf_cont : ContinuousAt f ζ₀ := hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hζ₀)
          have hlim_comp : Tendsto (fun n => f (f^[n] 0)) (u : Filter ℕ) (𝓝 (f ζ₀)) :=
            hf_cont.tendsto.comp hpt0
          have heq_seq : (fun n => f (f^[n] 0)) = (fun n => f^[n] (f 0)) := by
            ext n
            rw [← Function.iterate_succ_apply' f n 0, Function.iterate_succ_apply f n 0]
          rw [heq_seq] at hlim_comp
          exact hfix ζ₀ hζ₀ (tendsto_nhds_unique hlim_comp hptf0)
        · have hφ_an : AnalyticOnNhd ℂ φ_c (ball 0 1) := hφ_diff.analyticOnNhd isOpen_ball
          have hopen : IsOpen (φ_c '' ball 0 1) := by
            rcases hφ_an.is_constant_or_isOpen (convex_ball 0 1).isPreconnected with ⟨c₀, hc₀⟩ | hop
            · exfalso
              apply hconst
              intro z hz
              exact (hc₀ z hz).trans (hc₀ 0 (mem_ball_self zero_lt_one)).symm
            · exact hop (ball 0 1) Subset.rfl isOpen_ball
          have hφ0_mem : φ_c 0 ∈ φ_c '' ball 0 1 := mem_image_of_mem φ_c (mem_ball_self zero_lt_one)
          obtain ⟨δ, hδ_pos, hδ_sub⟩ := Metric.isOpen_iff.mp hopen (φ_c 0) hφ0_mem
          have hH_const : ∀ z ∈ ball (0 : ℂ) 1, horocycleVal w (f (φ_c z)) = horocycleVal w (φ_c z) := by
            intro z hz
            let seqH : ℕ → ℝ := fun n => horocycleVal w (f^[n] z)
            have hanti : Antitone seqH := antitone_nat_of_succ_le fun n => by
              dsimp only [seqH]
              rw [Function.iterate_succ_apply']
              exact hw_horo _ ((iterate_differentiableOn hf hm n).2 hz)
            have hbdd : BddBelow (range seqH) := by
              refine ⟨0, ?_⟩
              rintro _ ⟨n, rfl⟩
              exact horocycleVal_nonneg ((iterate_differentiableOn hf hm n).2 hz)
            have hlim_atTop : Tendsto seqH atTop (𝓝 (⨅ n, seqH n)) := tendsto_atTop_ciInf hanti hbdd
            have hlim_u1 : Tendsto seqH (u : Filter ℕ) (𝓝 (⨅ n, seqH n)) := hlim_atTop.mono_left hu
            have hlim_u2 : Tendsto (fun n => seqH (n + 1)) (u : Filter ℕ) (𝓝 (⨅ n, seqH n)) :=
              (hlim_atTop.comp (tendsto_add_atTop_nat 1)).mono_left hu
            have hcontH : ContinuousOn (horocycleVal w) (ball 0 1) := fun y hy => by
              refine ContinuousAt.continuousWithinAt ?_
              unfold horocycleVal
              have hden : 1 - Complex.normSq y ≠ 0 := by
                have := mem_ball_zero_iff.mp hy
                rw [Complex.normSq_eq_norm_sq]
                nlinarith [norm_nonneg y]
              exact ((Complex.continuous_normSq.comp
                (continuous_const.sub (continuous_const.mul continuous_id))).continuousAt).div
                ((continuous_const.sub Complex.continuous_normSq).continuousAt) hden
            have hφz_mem : φ_c z ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hφ_lt z hz)
            have hfφz_mem : f (φ_c z) ∈ ball (0 : ℂ) 1 := hm hφz_mem
            have hptz : Tendsto (fun n => f^[n] z) (u : Filter ℕ) (𝓝 (φ_c z)) := hloc_u.tendsto_at hz
            have hlim_Hy : Tendsto seqH (u : Filter ℕ) (𝓝 (horocycleVal w (φ_c z))) :=
              (hcontH.continuousAt (isOpen_ball.mem_nhds hφz_mem)).tendsto.comp hptz
            have hf_cont : ContinuousAt f (φ_c z) := hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hφz_mem)
            have hptfz : Tendsto (fun n => f^[n + 1] z) (u : Filter ℕ) (𝓝 (f (φ_c z))) :=
              (hf_cont.tendsto.comp hptz).congr fun n => (Function.iterate_succ_apply' f n z).symm
            have hlim_Hfy : Tendsto (fun n => seqH (n + 1)) (u : Filter ℕ) (𝓝 (horocycleVal w (f (φ_c z)))) :=
              (hcontH.continuousAt (isOpen_ball.mem_nhds hfφz_mem)).tendsto.comp hptfz
            have heq1 : ⨅ n, seqH n = horocycleVal w (φ_c z) := tendsto_nhds_unique hlim_u1 hlim_Hy
            have heq2 : ⨅ n, seqH n = horocycleVal w (f (φ_c z)) := tendsto_nhds_unique hlim_u2 hlim_Hfy
            exact heq2.symm.trans heq1
          have hden_unit : ∀ v ∈ ball (0 : ℂ) 1, 1 - conj w * v ≠ 0 := by
            intro v hv h
            have h1 : ‖conj w * v‖ = 1 := by rw [sub_eq_zero.mp h |>.symm, norm_one]
            rw [norm_mul, Complex.norm_conj, hw_norm, one_mul] at h1
            have := mem_ball_zero_iff.mp hv
            linarith
          let ψ : ℂ → ℂ := fun v => (1 + conj w * v) / (1 - conj w * v)
          have hψ_diff : DifferentiableOn ℂ ψ (ball 0 1) := fun v hv => by
            have hden : 1 - conj w * v ≠ 0 := hden_unit v hv
            exact (((differentiableAt_const 1).add ((differentiableAt_const (conj w)).mul differentiableAt_id)).div
              ((differentiableAt_const 1).sub ((differentiableAt_const (conj w)).mul differentiableAt_id)) hden).differentiableWithinAt
          have hψ_re : ∀ v ∈ ball (0 : ℂ) 1, (ψ v).re = (horocycleVal w v)⁻¹ := by
            intro v hv
            have hden_ne : 1 - conj w * v ≠ 0 := hden_unit v hv
            have hns_pos : 0 < Complex.normSq (1 - conj w * v) := Complex.normSq_pos.mpr hden_ne
            have hw2 : w.re * w.re + w.im * w.im = 1 := by
              have h1w : Complex.normSq w = 1 := by
                rw [Complex.normSq_eq_norm_sq, hw_norm, one_pow]
              simpa [Complex.normSq_apply] using h1w
            have hre_num : ((1 + conj w * v) * conj (1 - conj w * v)).re = 1 - Complex.normSq v := by
              simp only [Complex.add_re, Complex.sub_re, Complex.add_im, Complex.sub_im,
                Complex.mul_re, Complex.mul_im, Complex.one_re, Complex.one_im,
                Complex.conj_re, Complex.conj_im, Complex.normSq_apply]
              linear_combination -(v.re ^ 2 + v.im ^ 2) * hw2
            have hdiv : ψ v = ((1 + conj w * v) * conj (1 - conj w * v)) / (Complex.normSq (1 - conj w * v) : ℂ) := by
              dsimp only [ψ]
              rw [div_eq_mul_inv, Complex.inv_def, ← mul_assoc, div_eq_mul_inv, Complex.ofReal_inv]
            rw [hdiv, Complex.div_ofReal_re, hre_num]
            simp [horocycleVal, inv_div]
          let g : ℂ → ℂ := fun v => ψ (f v) - ψ v
          have hg_diff : DifferentiableOn ℂ g (ball 0 1) := (hψ_diff.comp hf hm).sub hψ_diff
          have hg_an : AnalyticOnNhd ℂ g (ball 0 1) := hg_diff.analyticOnNhd isOpen_ball
          have hB_sub : ball (φ_c 0) δ ⊆ ball 0 1 := by
            intro v hv
            rcases hδ_sub hv with ⟨z, hz, rfl⟩
            exact mem_ball_zero_iff.mpr (hφ_lt z hz)
          have hg_re0 : ∀ v ∈ ball (φ_c 0) δ, (g v).re = 0 := by
            intro v hv
            rcases hδ_sub hv with ⟨z, hz, rfl⟩
            have h1 : φ_c z ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hφ_lt z hz)
            have h2 : f (φ_c z) ∈ ball (0 : ℂ) 1 := hm h1
            simp only [g, Complex.sub_re, hψ_re _ h2, hψ_re _ h1, hH_const z hz, sub_self]
          obtain ⟨c, hc_B⟩ := (hg_an.mono hB_sub).eq_const_of_re_eq_const hg_re0
            isOpen_ball ((convex_ball (φ_c 0) δ).isConnected (nonempty_ball.mpr hδ_pos))
          have hg_ev : g =ᶠ[𝓝 (φ_c 0)] (fun _ => c) :=
            Eventually.mono (ball_mem_nhds (φ_c 0) hδ_pos) hc_B
          have hg_all : ∀ v ∈ ball (0 : ℂ) 1, g v = c :=
            hg_an.eqOn_of_preconnected_of_eventuallyEq analyticOnNhd_const
              (convex_ball 0 1).isPreconnected (mem_ball_zero_iff.mpr (hφ_lt 0 (by simp))) hg_ev
          by_cases hc0 : c = 0
          · have hg0 : ψ (f 0) - ψ 0 = 0 := by simpa [g, hc0] using hg_all 0 (by simp)
            have hψ_eq : ψ (f 0) = ψ 0 := sub_eq_zero.mp hg0
            have hψ0 : ψ 0 = 1 := by simp [ψ]
            rw [hψ0] at hψ_eq
            have hden : 1 - conj w * f 0 ≠ 0 := hden_unit (f 0) (hm (by simp : (0 : ℂ) ∈ ball 0 1))
            have hmul : 1 + conj w * f 0 = 1 - conj w * f 0 := (div_eq_one_iff_eq hden).mp hψ_eq
            have hcw : conj w * f 0 = 0 := by
              have : 2 * (conj w * f 0) = 0 := by linear_combination hmul
              exact (mul_eq_zero.mp this).resolve_left (by norm_num)
            have hcw_ne : conj w ≠ 0 := by
              intro h
              have := norm_eq_zero.mpr h
              rw [Complex.norm_conj, hw_norm] at this
              norm_num at this
            exact hfix 0 (by simp : (0 : ℂ) ∈ ball 0 1) ((mul_eq_zero.mp hcw).resolve_left hcw_ne)
          · have hψ_iter : ∀ n : ℕ, ψ (f^[n] 0) = 1 + (n : ℂ) * c := by
              intro n
              induction n with
              | zero => simp [ψ]
              | succ n ih =>
                rw [Function.iterate_succ_apply']
                have hmem : f^[n] 0 ∈ ball (0 : ℂ) 1 :=
                  (iterate_differentiableOn hf hm n).2 (by simp : (0 : ℂ) ∈ ball 0 1)
                have hgn := hg_all (f^[n] 0) hmem
                dsimp only [g] at hgn
                push_cast
                linear_combination hgn + ih
            have hc_norm : 0 < ‖c‖ := norm_pos_iff.mpr hc0
            have hnorm_atTop : Tendsto (fun n : ℕ => ‖ψ (f^[n] 0)‖) atTop atTop := by
              have hge : ∀ n : ℕ, (n : ℝ) * ‖c‖ - 1 ≤ ‖ψ (f^[n] 0)‖ := fun n => by
                rw [hψ_iter n]
                calc (n : ℝ) * ‖c‖ - 1 = ‖(n : ℂ) * c‖ - ‖(-1 : ℂ)‖ := by
                      rw [norm_mul, Complex.norm_natCast, norm_neg, norm_one]
                  _ ≤ ‖(n : ℂ) * c - (-1 : ℂ)‖ := norm_sub_norm_le _ _
                  _ = ‖1 + (n : ℂ) * c‖ := by rw [sub_neg_eq_add, add_comm]
              have hlin : Tendsto (fun n : ℕ => (n : ℝ) * ‖c‖ - 1) atTop atTop := by
                rw [Filter.tendsto_atTop_atTop]
                intro b
                obtain ⟨N, hN⟩ := exists_nat_gt ((b + 1) / ‖c‖)
                refine ⟨N, fun n hn => ?_⟩
                have h1 : (b + 1) / ‖c‖ < (n : ℝ) := hN.trans_le (Nat.cast_le.mpr hn)
                have h2 : b + 1 < (n : ℝ) * ‖c‖ := (div_lt_iff₀ hc_norm).mp h1
                linarith
              exact tendsto_atTop_mono hge hlin
            have hφ0_ball : φ_c 0 ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (hφ_lt 0 (by simp : (0 : ℂ) ∈ ball 0 1))
            have hψ_cont0 : ContinuousAt ψ (φ_c 0) :=
              (hψ_diff.continuousOn.continuousAt (isOpen_ball.mem_nhds hφ0_ball))
            have hlim_ψ : Tendsto (fun n : ℕ => ‖ψ (f^[n] 0)‖) (u : Filter ℕ) (𝓝 ‖ψ (φ_c 0)‖) :=
              continuous_norm.continuousAt.tendsto.comp (hψ_cont0.tendsto.comp (hloc_u.tendsto_at (by simp : (0 : ℂ) ∈ ball 0 1)))
            exact not_tendsto_nhds_of_tendsto_atTop (hnorm_atTop.mono_left hu) _ hlim_ψ
    have hφ_eq : φ = w₀ := by
      change UniformOnFun.toFun 𝔖 φ = UniformOnFun.toFun 𝔖 w₀
      ext ⟨z, hz⟩
      have h1 : φ_c z = UniformOnFun.toFun 𝔖 φ ⟨z, hz⟩ := by
        dsimp only [φ_c]; split_ifs; rfl
      rw [← h1]
      exact hφ_eq_w z hz
    rwa [← hφ_eq]
  rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
  intro K hKsub hKcomp
  have hunif_D := (UniformOnFun.tendsto_iff_tendstoUniformlyOn).mp hG_tendsto
  let K_D : Set D := ((↑) : D → ℂ) ⁻¹' K
  have hK_D_comp : IsCompact K_D := by
    rw [Topology.IsEmbedding.subtypeVal.isInducing.isCompact_iff, Subtype.image_preimage_coe,
      inter_eq_right.mpr hKsub]
    exact hKcomp
  have hKD := hunif_D K_D hK_D_comp
  rw [Metric.tendstoUniformlyOn_iff] at hKD ⊢
  intro ε hε
  filter_upwards [hKD ε hε] with n hn z hz
  have hzD : z ∈ ball (0 : ℂ) 1 := hKsub hz
  simpa [G, w₀, dist_comm] using hn ⟨z, hzD⟩ hz
