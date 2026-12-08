import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.OpenMapping
import Mathlib.Topology.Sequences
import Mathlib.Topology.UniformSpace.LocallyUniformConvergence
import Mathlib.Tactic

section P7

open Complex Metric Filter Topology
open scoped ComplexConjugate

/-- Möbius map of the disc sending `a` to `0`. -/
noncomputable def p7T (a z : ℂ) : ℂ := (z - a) / (1 - conj a * z)

lemma p7_KI (a z : ℂ) :
    ‖1 - conj a * z‖ ^ 2 - ‖z - a‖ ^ 2 = (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) := by
  simp only [Complex.sq_norm, Complex.normSq_apply]
  simp
  ring

lemma p7_den_ne {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : 1 - conj a * z ≠ 0 := by
  intro h
  have h1 : conj a * z = 1 := (sub_eq_zero.mp h).symm
  have h2 : ‖conj a * z‖ = 1 := by rw [h1, norm_one]
  rw [norm_mul, Complex.norm_conj] at h2
  nlinarith [norm_nonneg a, norm_nonneg z]

lemma p7_den_pos {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : 0 < ‖1 - conj a * z‖ :=
  norm_pos_iff.mpr (p7_den_ne ha hz)

lemma p7_T_lt {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) : ‖p7T a z‖ < 1 := by
  rw [p7T, norm_div, div_lt_one (p7_den_pos ha hz)]
  have h := p7_KI a z
  have h1 : 0 < (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) := by
    apply mul_pos <;> nlinarith [norm_nonneg a, norm_nonneg z]
  have h2 : ‖z - a‖ ^ 2 < ‖1 - conj a * z‖ ^ 2 := by linarith
  exact lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) h2

lemma p7_T_diff (a : ℂ) (ha : ‖a‖ < 1) : DifferentiableOn ℂ (p7T a) (ball 0 1) := by
  have h : DifferentiableOn ℂ (fun z : ℂ => (z - a) / (1 - conj a * z)) (ball 0 1) := by
    apply DifferentiableOn.div
    · exact differentiableOn_id.sub (differentiableOn_const a)
    · exact (differentiableOn_const 1).sub ((differentiableOn_const _).mul differentiableOn_id)
    · intro z hz
      exact p7_den_ne ha (mem_ball_zero_iff.mp hz)
  exact h

lemma p7_T_self (a : ℂ) : p7T a a = 0 := by simp [p7T]

lemma p7_T_neg_zero (a : ℂ) : p7T (-a) 0 = a := by simp [p7T]

lemma p7_T_inv {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) : p7T (-a) (p7T a b) = b := by
  have h1 : 1 - conj a * b ≠ 0 := p7_den_ne ha hb
  have h2 : 1 - conj a * a ≠ 0 := p7_den_ne ha ha
  have e1 : p7T a b - -a = b * (1 - conj a * a) / (1 - conj a * b) := by
    unfold p7T
    rw [sub_neg_eq_add, div_add' _ _ _ h1]
    congr 1
    ring
  have e2 : 1 - conj (-a) * p7T a b = (1 - conj a * a) / (1 - conj a * b) := by
    unfold p7T
    rw [map_neg, eq_div_iff h1]
    calc (1 - -conj a * ((b - a) / (1 - conj a * b))) * (1 - conj a * b)
        = (1 - conj a * b) + conj a * ((b - a) / (1 - conj a * b) * (1 - conj a * b)) := by
          ring
      _ = (1 - conj a * b) + conj a * (b - a) := by rw [div_mul_cancel₀ _ h1]
      _ = 1 - conj a * a := by ring
  have e3 : p7T (-a) (p7T a b) = (p7T a b - -a) / (1 - conj (-a) * p7T a b) := rfl
  rw [e3, e1, e2, div_div_div_cancel_right₀ h1, mul_div_cancel_right₀ b h2]

/-- Schwarz–Pick. -/
lemma p7_SP (g : ℂ → ℂ) (hg : DifferentiableOn ℂ g (ball 0 1))
    (hm : Set.MapsTo g (ball 0 1) (ball 0 1)) {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1) :
    ‖p7T (g a) (g b)‖ ≤ ‖p7T a b‖ := by
  have hga : ‖g a‖ < 1 := mem_ball_zero_iff.mp (hm (mem_ball_zero_iff.mpr ha))
  have hna : ‖-a‖ < 1 := by rwa [norm_neg]
  have hmapsT : Set.MapsTo (p7T (-a)) (ball 0 1) (ball 0 1) := fun z hz =>
    mem_ball_zero_iff.mpr (p7_T_lt hna (mem_ball_zero_iff.mp hz))
  have hmapsT' : Set.MapsTo (p7T (g a)) (ball 0 1) (ball 0 1) := fun z hz =>
    mem_ball_zero_iff.mpr (p7_T_lt hga (mem_ball_zero_iff.mp hz))
  have hd : DifferentiableOn ℂ (fun z => p7T (g a) (g (p7T (-a) z))) (ball 0 1) :=
    ((p7_T_diff (g a) hga).comp hg hm).comp (p7_T_diff (-a) hna) hmapsT
  have hmaps : Set.MapsTo (fun z => p7T (g a) (g (p7T (-a) z))) (ball 0 1) (closedBall 0 1) :=
    fun z hz => ball_subset_closedBall (hmapsT' (hm (hmapsT hz)))
  have h0 : (fun z => p7T (g a) (g (p7T (-a) z))) 0 = 0 := by
    show p7T (g a) (g (p7T (-a) 0)) = 0
    rw [p7_T_neg_zero, p7_T_self]
  have hz : ‖p7T a b‖ < 1 := p7_T_lt ha hb
  have h : ‖p7T (g a) (g (p7T (-a) (p7T a b)))‖ ≤ ‖p7T a b‖ :=
    Complex.norm_le_norm_of_mapsTo_ball hd hmaps h0 hz
  rwa [p7_T_inv ha hb] at h

lemma p7_shrink {u v : ℂ} (hu : ‖u‖ < 1) (hv : ‖v‖ < 1) (huv : u ≠ v) {r : ℝ}
    (hr0 : 0 < r) (hr1 : r < 1) :
    ‖p7T ((r : ℂ) * u) ((r : ℂ) * v)‖ < ‖p7T u v‖ := by
  have nu : ‖(r : ℂ) * u‖ = r * ‖u‖ := by
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
  have nv : ‖(r : ℂ) * v‖ = r * ‖v‖ := by
    rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
  have hA : 0 ≤ ‖u‖ := norm_nonneg u
  have hB : 0 ≤ ‖v‖ := norm_nonneg v
  have hru : ‖(r : ℂ) * u‖ < 1 := by rw [nu]; nlinarith
  have hrv : ‖(r : ℂ) * v‖ < 1 := by rw [nv]; nlinarith
  have hd1 := p7_den_pos hu hv
  have hd2 := p7_den_pos hru hrv
  have hnum : ‖(r : ℂ) * v - (r : ℂ) * u‖ = r * ‖v - u‖ := by
    rw [← mul_sub, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
  have hvu : 0 < ‖v - u‖ := norm_pos_iff.mpr (sub_ne_zero.mpr (Ne.symm huv))
  have key : r * ‖1 - conj u * v‖ < ‖1 - conj ((r : ℂ) * u) * ((r : ℂ) * v)‖ := by
    have k1 := p7_KI u v
    have k2 := p7_KI ((r : ℂ) * u) ((r : ℂ) * v)
    rw [hnum, nu, nv] at k2
    have e1 : r ^ 2 * ((1 - ‖u‖ ^ 2) * (1 - ‖v‖ ^ 2)) <
        (1 - (r * ‖u‖) ^ 2) * (1 - (r * ‖v‖) ^ 2) := by
      have a1 : r ^ 2 * (1 - ‖u‖ ^ 2) < 1 - (r * ‖u‖) ^ 2 := by nlinarith
      have a2 : 1 - ‖v‖ ^ 2 ≤ 1 - (r * ‖v‖) ^ 2 := by nlinarith
      have a3 : 0 < 1 - ‖v‖ ^ 2 := by nlinarith
      have a4 : 0 < 1 - (r * ‖u‖) ^ 2 := by nlinarith
      calc r ^ 2 * ((1 - ‖u‖ ^ 2) * (1 - ‖v‖ ^ 2))
          = (r ^ 2 * (1 - ‖u‖ ^ 2)) * (1 - ‖v‖ ^ 2) := by ring
        _ < (1 - (r * ‖u‖) ^ 2) * (1 - ‖v‖ ^ 2) := mul_lt_mul_of_pos_right a1 a3
        _ ≤ (1 - (r * ‖u‖) ^ 2) * (1 - (r * ‖v‖) ^ 2) := mul_le_mul_of_nonneg_left a2 a4.le
    have e2 : (r * ‖1 - conj u * v‖) ^ 2 =
        r ^ 2 * ‖v - u‖ ^ 2 + r ^ 2 * ((1 - ‖u‖ ^ 2) * (1 - ‖v‖ ^ 2)) := by
      rw [mul_pow, ← k1]; ring
    have e3 : (r * ‖1 - conj u * v‖) ^ 2 <
        ‖1 - conj ((r : ℂ) * u) * ((r : ℂ) * v)‖ ^ 2 := by
      rw [e2]
      have : (r * ‖v - u‖) ^ 2 = r ^ 2 * ‖v - u‖ ^ 2 := by ring
      linarith
    exact lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) e3
  unfold p7T
  rw [norm_div, norm_div, div_lt_div_iff₀ hd2 hd1, hnum]
  calc r * ‖v - u‖ * ‖1 - conj u * v‖ = ‖v - u‖ * (r * ‖1 - conj u * v‖) := by ring
    _ < ‖v - u‖ * ‖1 - conj ((r : ℂ) * u) * ((r : ℂ) * v)‖ := mul_lt_mul_of_pos_left key hvu

lemma p7_fixed (f : ℂ → ℂ) (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : Set.MapsTo f (ball 0 1) (ball 0 1)) {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1) :
    ∃ z : ℂ, ‖z‖ ≤ r ∧ (r : ℂ) * f z = z := by
  have hKsub : closedBall (0 : ℂ) r ⊆ ball 0 1 := closedBall_subset_ball hr1
  have hgK : ∀ z ∈ ball (0 : ℂ) 1, (r : ℂ) * f z ∈ closedBall (0 : ℂ) r := by
    intro z hz
    rw [mem_closedBall_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hr0.le]
    have := mem_ball_zero_iff.mp (hm hz)
    nlinarith
  have hgc : ContinuousOn (fun z => (r : ℂ) * f z) (closedBall 0 r) :=
    (continuousOn_const.mul hf.continuousOn).mono hKsub
  have hφc : ContinuousOn (fun z => ‖p7T z ((r : ℂ) * f z)‖) (closedBall 0 r) := by
    apply ContinuousOn.norm
    have h : ContinuousOn (fun z : ℂ => ((r : ℂ) * f z - z) / (1 - conj z * ((r : ℂ) * f z)))
        (closedBall 0 r) := by
      apply ContinuousOn.div
      · exact hgc.sub continuousOn_id
      · exact continuousOn_const.sub ((Complex.continuous_conj.continuousOn).mul hgc)
      · intro z hz
        exact p7_den_ne (mem_ball_zero_iff.mp (hKsub hz))
          (mem_ball_zero_iff.mp (hKsub (hgK z (hKsub hz))))
    exact h
  obtain ⟨z, hzK, hzmin⟩ := (isCompact_closedBall (0 : ℂ) r).exists_isMinOn
    ⟨0, mem_closedBall_self hr0.le⟩ hφc
  refine ⟨z, mem_closedBall_zero_iff.mp hzK, ?_⟩
  by_contra hne
  have hz1 : ‖z‖ < 1 := mem_ball_zero_iff.mp (hKsub hzK)
  have hgzK := hgK z (hKsub hzK)
  have hgz1 : ‖(r : ℂ) * f z‖ < 1 := mem_ball_zero_iff.mp (hKsub hgzK)
  have hmin : ‖p7T z ((r : ℂ) * f z)‖ ≤
      ‖p7T ((r : ℂ) * f z) ((r : ℂ) * f ((r : ℂ) * f z))‖ := hzmin hgzK
  have hfz : ‖f z‖ < 1 := mem_ball_zero_iff.mp (hm (hKsub hzK))
  have hfgz : ‖f ((r : ℂ) * f z)‖ < 1 := mem_ball_zero_iff.mp (hm (hKsub hgzK))
  have hstrict : ‖p7T ((r : ℂ) * f z) ((r : ℂ) * f ((r : ℂ) * f z))‖ <
      ‖p7T z ((r : ℂ) * f z)‖ := by
    by_cases hff : f z = f ((r : ℂ) * f z)
    · rw [← hff, p7_T_self, norm_zero, norm_pos_iff, p7T]
      exact div_ne_zero (sub_ne_zero.mpr hne) (p7_den_ne hz1 hgz1)
    · calc ‖p7T ((r : ℂ) * f z) ((r : ℂ) * f ((r : ℂ) * f z))‖
          < ‖p7T (f z) (f ((r : ℂ) * f z))‖ := p7_shrink hfz hfgz hff hr0 hr1
        _ ≤ ‖p7T z ((r : ℂ) * f z)‖ := p7_SP f hf hm hz1 hgz1
  exact absurd hmin (not_le.mpr hstrict)


lemma p7_horo {a x y : ℂ} (ha : ‖a‖ < 1) (hx : ‖x‖ < 1) (hy : ‖y‖ < 1)
    (h : ‖p7T a y‖ ≤ ‖p7T a x‖) :
    (1 - ‖x‖ ^ 2) * ‖1 - conj a * y‖ ^ 2 ≤ (1 - ‖y‖ ^ 2) * ‖1 - conj a * x‖ ^ 2 := by
  have hdx := p7_den_pos ha hx
  have hdy := p7_den_pos ha hy
  unfold p7T at h
  rw [norm_div, norm_div, div_le_div_iff₀ hdy hdx] at h
  have h2 : (‖y - a‖ * ‖1 - conj a * x‖) ^ 2 ≤ (‖x - a‖ * ‖1 - conj a * y‖) ^ 2 :=
    pow_le_pow_left₀ (by positivity) h 2
  have kx := p7_KI a x
  have ky := p7_KI a y
  have hα : 0 < 1 - ‖a‖ ^ 2 := by nlinarith [norm_nonneg a]
  rw [mul_pow, mul_pow] at h2
  have e1 : ‖y - a‖ ^ 2 = ‖1 - conj a * y‖ ^ 2 - (1 - ‖a‖ ^ 2) * (1 - ‖y‖ ^ 2) := by linarith
  have e2 : ‖x - a‖ ^ 2 = ‖1 - conj a * x‖ ^ 2 - (1 - ‖a‖ ^ 2) * (1 - ‖x‖ ^ 2) := by linarith
  rw [e1, e2] at h2
  have h3 : (1 - ‖a‖ ^ 2) * ((1 - ‖x‖ ^ 2) * ‖1 - conj a * y‖ ^ 2) ≤
      (1 - ‖a‖ ^ 2) * ((1 - ‖y‖ ^ 2) * ‖1 - conj a * x‖ ^ 2) := by nlinarith
  exact le_of_mul_le_mul_left h3 hα

lemma p7_conv {w : ℂ} (hw : ‖w‖ = 1) (x : ℂ) : ‖1 - conj w * x‖ = ‖w - x‖ := by
  have h1 : w * (1 - conj w * x) = w - x := by
    have h2 : w * conj w = 1 := by
      rw [Complex.mul_conj, Complex.normSq_eq_norm_sq, hw]; simp
    rw [mul_sub, mul_one, ← mul_assoc, h2, one_mul]
  rw [← h1, norm_mul, hw, one_mul]

lemma p7_wolff (f : ℂ → ℂ) (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : Set.MapsTo f (ball 0 1) (ball 0 1))
    (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z ∈ ball (0 : ℂ) 1,
      (1 - ‖z‖ ^ 2) * ‖w - f z‖ ^ 2 ≤ (1 - ‖f z‖ ^ 2) * ‖w - z‖ ^ 2 := by
  obtain ⟨rr, hrr⟩ : ∃ rr : ℕ → ℝ, rr = fun k : ℕ => 1 - 1 / ((k : ℝ) + 2) := ⟨_, rfl⟩
  have hrr0 : ∀ k, 0 < rr k := by
    intro k
    rw [hrr]
    have h1 : (0 : ℝ) < (k : ℝ) + 2 := by positivity
    have h2 : 1 / ((k : ℝ) + 2) < 1 := by
      rw [div_lt_one h1]
      have : (0 : ℝ) ≤ k := Nat.cast_nonneg k
      linarith
    simp only
    linarith
  have hrr1 : ∀ k, rr k < 1 := by
    intro k
    rw [hrr]
    have h1 : (0 : ℝ) < 1 / ((k : ℝ) + 2) := by positivity
    simp only
    linarith
  have hrrlim : Tendsto rr atTop (𝓝 1) := by
    have h1 : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 2)) atTop (𝓝 0) := by
      have h2 := tendsto_one_div_add_atTop_nhds_zero_nat (𝕜 := ℝ)
      have h3 := h2.comp (tendsto_add_atTop_nat 1)
      refine h3.congr fun k => ?_
      simp only [Function.comp]
      push_cast
      ring_nf
    have h4 := (tendsto_const_nhds (x := (1 : ℝ))).sub h1
    rw [sub_zero] at h4
    rw [hrr]
    exact h4
  choose zz hzz1 hzz2 using fun k => p7_fixed f hf hm (hrr0 k) (hrr1 k)
  have hzzmem : ∀ k, zz k ∈ closedBall (0 : ℂ) 1 := fun k =>
    mem_closedBall_zero_iff.mpr ((hzz1 k).trans (hrr1 k).le)
  obtain ⟨w, hw, ψ, hψ, hlim⟩ := (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq hzzmem
  have hw1 : ‖w‖ ≤ 1 := mem_closedBall_zero_iff.mp hw
  have hrrψ : Tendsto (fun k => rr (ψ k)) atTop (𝓝 1) := hrrlim.comp hψ.tendsto_atTop
  have hrc : Tendsto (fun k => ((rr (ψ k) : ℝ) : ℂ)) atTop (𝓝 (1 : ℂ)) :=
    (Complex.continuous_ofReal.tendsto 1).comp hrrψ
  have hwnorm : ‖w‖ = 1 := by
    by_contra hne
    have hwlt : ‖w‖ < 1 := lt_of_le_of_ne hw1 hne
    have hwball : w ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr hwlt
    have hfc : ContinuousAt f w := hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hwball)
    have h1 : Tendsto (fun k => f (zz (ψ k))) atTop (𝓝 (f w)) := hfc.tendsto.comp hlim
    have h2 : Tendsto (fun k => ((rr (ψ k) : ℝ) : ℂ) * f (zz (ψ k))) atTop
        (𝓝 ((1 : ℂ) * f w)) := hrc.mul h1
    have h3 : (fun k => ((rr (ψ k) : ℝ) : ℂ) * f (zz (ψ k))) = fun k => zz (ψ k) :=
      funext fun k => hzz2 (ψ k)
    rw [h3, one_mul] at h2
    have h4 : w = f w := tendsto_nhds_unique hlim h2
    exact hfix w hwball h4.symm
  refine ⟨w, hwnorm, ?_⟩
  intro z hz
  have hz1 : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
  have hk : ∀ k, (1 - ‖z‖ ^ 2) * ‖1 - conj (zz (ψ k)) * ((rr (ψ k) : ℂ) * f z)‖ ^ 2 ≤
      (1 - ‖(rr (ψ k) : ℂ) * f z‖ ^ 2) * ‖1 - conj (zz (ψ k)) * z‖ ^ 2 := by
    intro k
    have ha1 : ‖zz (ψ k)‖ < 1 := lt_of_le_of_lt (hzz1 _) (hrr1 _)
    have hg : DifferentiableOn ℂ (fun z => (rr (ψ k) : ℂ) * f z) (ball 0 1) :=
      (differentiableOn_const _).mul hf
    have hgm : Set.MapsTo (fun z => (rr (ψ k) : ℂ) * f z) (ball 0 1) (ball 0 1) := by
      intro x hx
      rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (hrr0 _).le]
      have := mem_ball_zero_iff.mp (hm hx)
      nlinarith [hrr0 (ψ k), hrr1 (ψ k), norm_nonneg (f x)]
    have hsp : ‖p7T ((rr (ψ k) : ℂ) * f (zz (ψ k))) ((rr (ψ k) : ℂ) * f z)‖ ≤
        ‖p7T (zz (ψ k)) z‖ := p7_SP _ hg hgm ha1 hz1
    rw [hzz2 (ψ k)] at hsp
    exact p7_horo ha1 hz1 (mem_ball_zero_iff.mp (hgm hz)) hsp
  have hconj : Tendsto (fun k => conj (zz (ψ k))) atTop (𝓝 (conj w)) :=
    (Complex.continuous_conj.tendsto w).comp hlim
  have hL : Tendsto (fun k => (1 - ‖z‖ ^ 2) *
      ‖1 - conj (zz (ψ k)) * ((rr (ψ k) : ℂ) * f z)‖ ^ 2) atTop
      (𝓝 ((1 - ‖z‖ ^ 2) * ‖1 - conj w * ((1 : ℂ) * f z)‖ ^ 2)) :=
    tendsto_const_nhds.mul
      (((tendsto_const_nhds.sub (hconj.mul (hrc.mul tendsto_const_nhds))).norm).pow 2)
  have hR : Tendsto (fun k => (1 - ‖(rr (ψ k) : ℂ) * f z‖ ^ 2) *
      ‖1 - conj (zz (ψ k)) * z‖ ^ 2) atTop
      (𝓝 ((1 - ‖(1 : ℂ) * f z‖ ^ 2) * ‖1 - conj w * z‖ ^ 2)) :=
    (tendsto_const_nhds.sub (((hrc.mul tendsto_const_nhds).norm).pow 2)).mul
      (((tendsto_const_nhds.sub (hconj.mul tendsto_const_nhds)).norm).pow 2)
  have hlimineq := le_of_tendsto_of_tendsto' hL hR hk
  rw [one_mul, p7_conv hwnorm, p7_conv hwnorm] at hlimineq
  exact hlimineq

/-- Cayley-type transform with pole at `w`. -/
noncomputable def p7C (w x : ℂ) : ℂ := (w + x) / (w - x)

lemma p7_C_re {w x : ℂ} (hw : ‖w‖ = 1) :
    (p7C w x).re = (1 - ‖x‖ ^ 2) / ‖w - x‖ ^ 2 := by
  unfold p7C
  have h1 : Complex.normSq w = 1 := by rw [Complex.normSq_eq_norm_sq, hw]; norm_num
  have h2 : (w + x).re * (w - x).re + (w + x).im * (w - x).im =
      Complex.normSq w - Complex.normSq x := by
    simp only [Complex.normSq_apply, Complex.add_re, Complex.sub_re, Complex.add_im,
      Complex.sub_im]
    ring
  rw [Complex.div_re, ← add_div, h2, h1, Complex.sq_norm, Complex.sq_norm]

lemma p7_pointwise (f : ℂ → ℂ) (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : Set.MapsTo f (ball 0 1) (ball 0 1))
    (hfix : ∀ z ∈ ball (0 : ℂ) 1, f z ≠ z) (w : ℂ) (hw : ‖w‖ = 1)
    (hW : ∀ z ∈ ball (0 : ℂ) 1,
      (1 - ‖z‖ ^ 2) * ‖w - f z‖ ^ 2 ≤ (1 - ‖f z‖ ^ 2) * ‖w - z‖ ^ 2)
    (z0 : ℂ) (hz0 : z0 ∈ ball (0 : ℂ) 1) :
    Tendsto (fun n => f^[n] z0) atTop (𝓝 w) := by
  have hiter : ∀ n, f^[n] z0 ∈ ball (0 : ℂ) 1 := fun n => hm.iterate n hz0
  have hsucc : ∀ n, f^[n + 1] z0 = f (f^[n] z0) := fun n =>
    Function.iterate_succ_apply' f n z0
  have hne : ∀ x ∈ ball (0 : ℂ) 1, w - x ≠ 0 := by
    intro x hx h0
    have h1 : w = x := sub_eq_zero.mp h0
    have h2 := mem_ball_zero_iff.mp hx
    rw [← h1, hw] at h2
    exact lt_irrefl _ h2
  have hpos : ∀ x ∈ ball (0 : ℂ) 1, 0 < ‖w - x‖ := fun x hx => norm_pos_iff.mpr (hne x hx)
  have hmono : ∀ z ∈ ball (0 : ℂ) 1, (p7C w z).re ≤ (p7C w (f z)).re := by
    intro z hz
    rw [p7_C_re hw, p7_C_re hw,
      div_le_div_iff₀ (pow_pos (hpos z hz) 2) (pow_pos (hpos _ (hm hz)) 2)]
    exact hW z hz
  have hCdiff : DifferentiableOn ℂ (p7C w) (ball 0 1) := by
    have h : DifferentiableOn ℂ (fun x : ℂ => (w + x) / (w - x)) (ball 0 1) :=
      ((differentiableOn_const w).add differentiableOn_id).div
        ((differentiableOn_const w).sub differentiableOn_id) (fun x hx => hne x hx)
    exact h
  have hhd : DifferentiableOn ℂ (fun z => p7C w (f z) - p7C w z) (ball 0 1) :=
    (hCdiff.comp hf hm).sub hCdiff
  have hhre : ∀ z ∈ ball (0 : ℂ) 1, 0 ≤ (p7C w (f z) - p7C w z).re := by
    intro z hz
    rw [Complex.sub_re]
    linarith [hmono z hz]
  by_cases hcase : ∃ c ∈ ball (0 : ℂ) 1, (p7C w (f c) - p7C w c).re = 0
  · -- rigid case
    obtain ⟨c, hc, hc0⟩ := hcase
    obtain ⟨κ, hκ⟩ : ∃ κ, ∀ z ∈ ball (0 : ℂ) 1, p7C w (f z) - p7C w z = κ := by
      have hana : AnalyticOnNhd ℂ (fun z => p7C w (f z) - p7C w z) (ball 0 1) :=
        hhd.analyticOnNhd isOpen_ball
      rcases hana.is_constant_or_isOpen (convex_ball (0 : ℂ) 1).isPreconnected with
        ⟨κ, hκ⟩ | hopen
      · exact ⟨κ, hκ⟩
      · exfalso
        have ho := hopen (ball 0 1) subset_rfl isOpen_ball
        have hmem : (p7C w (f c) - p7C w c) ∈
            (fun z => p7C w (f z) - p7C w z) '' ball 0 1 := ⟨c, hc, rfl⟩
        obtain ⟨ε, hε, hball⟩ := Metric.isOpen_iff.mp ho _ hmem
        have hpt : (p7C w (f c) - p7C w c) - ((ε / 2 : ℝ) : ℂ) ∈
            ball (p7C w (f c) - p7C w c) ε := by
          rw [mem_ball, dist_eq_norm, sub_sub_cancel_left, norm_neg, Complex.norm_real,
            Real.norm_of_nonneg (by positivity)]
          linarith
        obtain ⟨z, hz, hzeq⟩ := hball hpt
        have h1 := hhre z hz
        have hzeq2 : p7C w (f z) - p7C w z =
            (p7C w (f c) - p7C w c) - ((ε / 2 : ℝ) : ℂ) := hzeq
        rw [hzeq2, Complex.sub_re, hc0, Complex.ofReal_re] at h1
        linarith
    have hκne : κ ≠ 0 := by
      intro h0
      have h00 := hκ 0 (mem_ball_self one_pos)
      rw [h0, sub_eq_zero] at h00
      have hf0 := hm (mem_ball_self (one_pos : (0 : ℝ) < 1))
      have hn1 := hne (f 0) hf0
      have hn2 := hne 0 (mem_ball_self one_pos)
      unfold p7C at h00
      rw [div_eq_div_iff hn1 hn2] at h00
      have hw0 : w ≠ 0 := by
        intro hw0
        rw [hw0, norm_zero] at hw
        exact zero_ne_one hw
      have h3 : 2 * w * f 0 = 0 := by linear_combination h00
      have h4 : f 0 = 0 := by
        rcases mul_eq_zero.mp h3 with h | h
        · exact absurd h (mul_ne_zero two_ne_zero hw0)
        · exact h
      exact hfix 0 (mem_ball_self one_pos) h4
    have horbit : ∀ n : ℕ, p7C w (f^[n] z0) = p7C w z0 + n * κ := by
      intro n
      induction n with
      | zero => simp
      | succ n ih =>
        rw [hsucc]
        have h1 := hκ _ (hiter n)
        rw [sub_eq_iff_eq_add] at h1
        rw [h1, ih]
        push_cast
        ring
    have hκpos : 0 < ‖κ‖ := norm_pos_iff.mpr hκne
    rw [Metric.tendsto_atTop]
    intro ε hε
    obtain ⟨N, hN⟩ := exists_nat_gt ((‖p7C w z0‖ + 2 / ε) / ‖κ‖)
    refine ⟨N, fun n hn => ?_⟩
    have h1 : ‖p7C w z0‖ + 2 / ε < n * ‖κ‖ := by
      have h2 : (N : ℝ) ≤ n := by exact_mod_cast hn
      have h3 := (div_lt_iff₀ hκpos).mp hN
      nlinarith
    have h2 : (n : ℝ) * ‖κ‖ - ‖p7C w z0‖ ≤ ‖p7C w (f^[n] z0)‖ := by
      rw [horbit n]
      have h3 := norm_sub_norm_le ((n : ℂ) * κ) (-(p7C w z0))
      rw [norm_neg, norm_mul, Complex.norm_natCast, sub_neg_eq_add] at h3
      rw [add_comm]
      exact h3
    have h3 : ‖w - f^[n] z0‖ * ‖p7C w (f^[n] z0)‖ = ‖w + f^[n] z0‖ := by
      unfold p7C
      rw [norm_div, mul_div_cancel₀ _ (hpos _ (hiter n)).ne']
    have h4 : ‖w + f^[n] z0‖ ≤ 2 := by
      have h5 := mem_ball_zero_iff.mp (hiter n)
      calc ‖w + f^[n] z0‖ ≤ ‖w‖ + ‖f^[n] z0‖ := norm_add_le _ _
        _ ≤ 2 := by linarith
    rw [dist_eq_norm, ← norm_neg, neg_sub]
    by_contra hcon
    push_neg at hcon
    have h5 : 2 / ε < ‖p7C w (f^[n] z0)‖ := by linarith
    have h6 : ε * (2 / ε) < ‖w - f^[n] z0‖ * ‖p7C w (f^[n] z0)‖ := by
      calc ε * (2 / ε) ≤ ‖w - f^[n] z0‖ * (2 / ε) :=
            mul_le_mul_of_nonneg_right hcon (by positivity)
        _ < ‖w - f^[n] z0‖ * ‖p7C w (f^[n] z0)‖ :=
            mul_lt_mul_of_pos_left h5 (hpos _ (hiter n))
    rw [mul_div_cancel₀ _ hε.ne'] at h6
    linarith
  · -- strict case
    push_neg at hcase
    have hstrict : ∀ z ∈ ball (0 : ℂ) 1, (p7C w z).re < (p7C w (f z)).re := by
      intro z hz
      have h1 := hhre z hz
      have h2 := hcase z hz
      have h3 : 0 < (p7C w (f z) - p7C w z).re := lt_of_le_of_ne h1 (Ne.symm h2)
      rw [Complex.sub_re] at h3
      linarith
    have hamono : Monotone (fun n => (p7C w (f^[n] z0)).re) :=
      monotone_nat_of_le_succ fun n => by
        show (p7C w (f^[n] z0)).re ≤ (p7C w (f^[n + 1] z0)).re
        rw [hsucc]
        exact (hstrict _ (hiter n)).le
    have hη : 0 < (p7C w z0).re := by
      rw [p7_C_re hw]
      apply div_pos
      · have := mem_ball_zero_iff.mp hz0
        nlinarith [norm_nonneg z0]
      · exact pow_pos (hpos z0 hz0) 2
    have hstep1 : Tendsto (fun n => 1 - ‖f^[n] z0‖ ^ 2) atTop (𝓝 0) := by
      by_contra hnot
      rw [Metric.tendsto_atTop] at hnot
      push_neg at hnot
      obtain ⟨ε, hε, hfreq⟩ := hnot
      have hKc : IsCompact {x : ℂ | ‖x‖ ^ 2 ≤ 1 - ε} := by
        apply IsCompact.of_isClosed_subset (isCompact_closedBall (0 : ℂ) 1)
        · exact isClosed_le (continuous_norm.pow 2) continuous_const
        · intro x hx
          rw [mem_closedBall_zero_iff]
          have h1 : ‖x‖ ^ 2 ≤ 1 - ε := hx
          nlinarith [norm_nonneg x]
      have hKsub : {x : ℂ | ‖x‖ ^ 2 ≤ 1 - ε} ⊆ ball (0 : ℂ) 1 := by
        intro x hx
        rw [mem_ball_zero_iff]
        have h1 : ‖x‖ ^ 2 ≤ 1 - ε := hx
        nlinarith [norm_nonneg x]
      have hfr : ∃ᶠ n in atTop, f^[n] z0 ∈ {x : ℂ | ‖x‖ ^ 2 ≤ 1 - ε} := by
        rw [Filter.frequently_atTop]
        intro N
        obtain ⟨n, hn, hd⟩ := hfreq N
        refine ⟨n, hn, ?_⟩
        have h1 := mem_ball_zero_iff.mp (hiter n)
        rw [Real.dist_eq, sub_zero,
          abs_of_nonneg (by nlinarith [norm_nonneg (f^[n] z0)])] at hd
        have h2 : ‖f^[n] z0‖ ^ 2 ≤ 1 - ε := by linarith
        exact h2
      obtain ⟨c0, hc0K, ψ, hψ, hlim⟩ := hKc.tendsto_subseq' hfr
      have hc0 : c0 ∈ ball (0 : ℂ) 1 := hKsub hc0K
      have hcontC : ContinuousAt (fun x => (p7C w x).re) c0 :=
        Complex.continuous_re.continuousAt.comp
          (hCdiff.continuousOn.continuousAt (isOpen_ball.mem_nhds hc0))
      have hcontCf : ContinuousAt (fun x => (p7C w (f x)).re) c0 :=
        Complex.continuous_re.continuousAt.comp
          ((hCdiff.comp hf hm).continuousOn.continuousAt (isOpen_ball.mem_nhds hc0))
      have t1 : Tendsto (fun k => (p7C w (f^[ψ (k + 1)] z0)).re) atTop
          (𝓝 (p7C w c0).re) :=
        (hcontC.tendsto.comp hlim).comp (tendsto_add_atTop_nat 1)
      have t2 : Tendsto (fun k => (p7C w (f^[ψ k + 1] z0)).re) atTop
          (𝓝 (p7C w (f c0)).re) := by
        have h1 := hcontCf.tendsto.comp hlim
        refine h1.congr fun k => ?_
        simp only [Function.comp]
        rw [hsucc]
      have hle : ∀ k, (p7C w (f^[ψ k + 1] z0)).re ≤ (p7C w (f^[ψ (k + 1)] z0)).re :=
        fun k => hamono (hψ (Nat.lt_succ_self k))
      have h2 := le_of_tendsto_of_tendsto' t2 t1 hle
      exact absurd h2 (not_le.mpr (hstrict c0 hc0))
    rw [Metric.tendsto_atTop]
    intro ε hε
    rw [Metric.tendsto_atTop] at hstep1
    obtain ⟨N, hN⟩ := hstep1 ((p7C w z0).re * ε ^ 2) (by positivity)
    refine ⟨N, fun n hn => ?_⟩
    have h1 := hN n hn
    have hzn := hiter n
    have hzn1 := mem_ball_zero_iff.mp hzn
    have hnn : 0 ≤ 1 - ‖f^[n] z0‖ ^ 2 := by nlinarith [norm_nonneg (f^[n] z0)]
    rw [Real.dist_eq, sub_zero, abs_of_nonneg hnn] at h1
    have h2 : (p7C w z0).re ≤ (p7C w (f^[n] z0)).re := hamono (Nat.zero_le n)
    have hp := pow_pos (hpos _ hzn) 2
    rw [p7_C_re hw (x := f^[n] z0)] at h2
    have h4 : (p7C w z0).re * ‖w - f^[n] z0‖ ^ 2 ≤ 1 - ‖f^[n] z0‖ ^ 2 :=
      (le_div_iff₀ hp).mp h2
    have h5 : ‖w - f^[n] z0‖ ^ 2 < ε ^ 2 := by
      by_contra hcon
      push_neg at hcon
      have := mul_le_mul_of_nonneg_left hcon hη.le
      linarith
    have h6 := lt_of_pow_lt_pow_left₀ 2 hε.le h5
    rw [dist_eq_norm, ← norm_neg, neg_sub]
    exact h6

lemma p7_iter_SP (f : ℂ → ℂ) (hf : DifferentiableOn ℂ f (ball 0 1))
    (hm : Set.MapsTo f (ball 0 1) (ball 0 1)) {a b : ℂ} (ha : ‖a‖ < 1) (hb : ‖b‖ < 1)
    (n : ℕ) : ‖p7T (f^[n] a) (f^[n] b)‖ ≤ ‖p7T a b‖ := by
  induction n with
  | zero => simp
  | succ n ih =>
    rw [Function.iterate_succ_apply', Function.iterate_succ_apply']
    exact (p7_SP f hf hm
      (mem_ball_zero_iff.mp (hm.iterate n (mem_ball_zero_iff.mpr ha)))
      (mem_ball_zero_iff.mp (hm.iterate n (mem_ball_zero_iff.mpr hb)))).trans ih

lemma p7_main (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  obtain ⟨w, hw, hW⟩ := p7_wolff f hf hm hfix
  refine ⟨w, hw, ?_⟩
  rw [Metric.tendstoLocallyUniformlyOn_iff]
  intro ε hε x hx
  have hx1 : ‖x‖ < 1 := mem_ball_zero_iff.mp hx
  have hδpos : 0 < (1 - ‖x‖) / 2 := by linarith
  refine ⟨ball x ((1 - ‖x‖) / 2), mem_nhdsWithin_of_mem_nhds (ball_mem_nhds x hδpos), ?_⟩
  have hpt := p7_pointwise f hf hm hfix w hw hW x hx
  have hnorm : Tendsto (fun n => 1 - ‖f^[n] x‖ ^ 2) atTop (𝓝 0) := by
    have h1 := ((continuous_norm.tendsto w).comp hpt).pow 2
    have h2 := (tendsto_const_nhds (x := (1 : ℝ))).sub h1
    rw [hw] at h2
    simpa using h2
  have ev1 : ∀ᶠ n in atTop, dist (f^[n] x) w < ε / 2 :=
    (Metric.tendsto_nhds.mp hpt) (ε / 2) (by positivity)
  have ev2 : ∀ᶠ n in atTop, dist (1 - ‖f^[n] x‖ ^ 2) 0 < 3 / 4 * (ε / 2) ^ 2 :=
    (Metric.tendsto_nhds.mp hnorm) _ (by positivity)
  filter_upwards [ev1, ev2] with n h1 h2 y hy
  have hy' : ‖y - x‖ < (1 - ‖x‖) / 2 := by rwa [mem_ball, dist_eq_norm] at hy
  have hy1 : ‖y‖ < 1 := by
    have h3 : ‖y‖ ≤ ‖x‖ + ‖y - x‖ := by
      calc ‖y‖ = ‖x + (y - x)‖ := by rw [add_sub_cancel]
        _ ≤ ‖x‖ + ‖y - x‖ := norm_add_le _ _
    linarith
  have hden : 1 - ‖x‖ ≤ ‖1 - conj x * y‖ := by
    have h3 : ‖conj x * y‖ ≤ ‖x‖ := by
      rw [norm_mul, Complex.norm_conj]
      nlinarith [norm_nonneg x, norm_nonneg y]
    have h4 := norm_sub_norm_le (1 : ℂ) (conj x * y)
    rw [norm_one] at h4
    linarith
  have hρ : ‖p7T x y‖ ≤ 1 / 2 := by
    unfold p7T
    rw [norm_div, div_le_iff₀ (p7_den_pos hx1 hy1)]
    linarith
  have han1 : ‖f^[n] x‖ < 1 := mem_ball_zero_iff.mp (hm.iterate n hx)
  have hbn1 : ‖f^[n] y‖ < 1 := mem_ball_zero_iff.mp (hm.iterate n (mem_ball_zero_iff.mpr hy1))
  have hρn : ‖p7T (f^[n] x) (f^[n] y)‖ ≤ 1 / 2 := (p7_iter_SP f hf hm hx1 hy1 n).trans hρ
  have hd := p7_den_pos han1 hbn1
  have h3 : ‖f^[n] y - f^[n] x‖ ≤ 1 / 2 * ‖1 - conj (f^[n] x) * f^[n] y‖ := by
    unfold p7T at hρn
    rw [norm_div, div_le_iff₀ hd] at hρn
    exact hρn
  have hKI := p7_KI (f^[n] x) (f^[n] y)
  have h4 : 3 / 4 * ‖1 - conj (f^[n] x) * f^[n] y‖ ^ 2 ≤ 1 - ‖f^[n] x‖ ^ 2 := by
    have h5 : ‖f^[n] y - f^[n] x‖ ^ 2 ≤ 1 / 4 * ‖1 - conj (f^[n] x) * f^[n] y‖ ^ 2 := by
      have h6 := pow_le_pow_left₀ (norm_nonneg _) h3 2
      rw [mul_pow] at h6
      linarith
    have hb2 : (1 - ‖f^[n] x‖ ^ 2) * (1 - ‖f^[n] y‖ ^ 2) ≤ 1 - ‖f^[n] x‖ ^ 2 := by
      apply mul_le_of_le_one_right
      · nlinarith [norm_nonneg (f^[n] x)]
      · nlinarith [sq_nonneg ‖f^[n] y‖]
    linarith
  rw [Real.dist_eq, sub_zero,
    abs_of_nonneg (by nlinarith [norm_nonneg (f^[n] x)])] at h2
  have h5 : ‖1 - conj (f^[n] x) * f^[n] y‖ ^ 2 < (ε / 2) ^ 2 := by linarith
  have h6 : ‖1 - conj (f^[n] x) * f^[n] y‖ < ε / 2 :=
    lt_of_pow_lt_pow_left₀ 2 (by positivity) h5
  have h7 : ‖1 - conj w * f^[n] y‖ ≤
      ‖1 - conj (f^[n] x) * f^[n] y‖ + ‖f^[n] x - w‖ := by
    have e : 1 - conj w * f^[n] y =
        (1 - conj (f^[n] x) * f^[n] y) + conj (f^[n] x - w) * f^[n] y := by
      rw [map_sub]; ring
    rw [e]
    calc ‖(1 - conj (f^[n] x) * f^[n] y) + conj (f^[n] x - w) * f^[n] y‖
        ≤ ‖1 - conj (f^[n] x) * f^[n] y‖ + ‖conj (f^[n] x - w) * f^[n] y‖ := norm_add_le _ _
      _ ≤ ‖1 - conj (f^[n] x) * f^[n] y‖ + ‖f^[n] x - w‖ := by
          rw [norm_mul, Complex.norm_conj]
          nlinarith [norm_nonneg (f^[n] x - w), norm_nonneg (f^[n] y)]
  rw [dist_eq_norm] at h1 ⊢
  rw [← p7_conv hw]
  linarith

end P7

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  exact p7_main f hf hm hfix

