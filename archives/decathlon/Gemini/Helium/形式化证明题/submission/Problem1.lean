import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.Deriv.Mul
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  have hu_cont : Continuous u := hu.continuous
  have hu_diff : Differentiable ℝ u := hu.differentiable (by norm_num)
  have hu1_cd : ContDiff ℝ 1 (deriv u) := by
    have h2 : ContDiff ℝ ((1 : WithTop ℕ∞) + 1) u := by
      have heq : (1 : WithTop ℕ∞) + 1 = 2 := by norm_num
      rwa [heq]
    exact (contDiff_succ_iff_deriv.mp h2).2.2
  have hu1_diff : Differentiable ℝ (deriv u) := hu1_cd.differentiable (by norm_num)
  have hu2_cont : Continuous (deriv (deriv u)) := hu1_cd.continuous_deriv (by norm_num)
  -- Extend ODE to closed interval [a, b] by continuity
  have hode_Icc : ∀ x ∈ Set.Icc a b, deriv (deriv u) x = -(q x * u x) := by
    have hcont : ContinuousOn (fun x => deriv (deriv u) x + q x * u x) (Set.Icc a b) :=
      hu2_cont.continuousOn.add (hq.mul hu_cont.continuousOn)
    have hcl : Set.Icc a b = closure (Set.Ioo a b) := (closure_Ioo hab.ne).symm
    intro x hx
    have h0 : deriv (deriv u) x + q x * u x = 0 := by
      have hsub : Set.Ioo a b ⊆ (fun y => deriv (deriv u) y + q y * u y) ⁻¹' {0} :=
        fun y hy => hode y hy
      have hclosed : IsClosed ((Set.Icc a b) ∩ (fun y => deriv (deriv u) y + q y * u y) ⁻¹' {0}) :=
        hcont.preimage_isClosed_of_isClosed isClosed_Icc isClosed_singleton
      have hmem : x ∈ closure (Set.Ioo a b) := hcl ▸ hx
      exact (closure_minimal (Set.subset_inter Set.Ioo_subset_Icc_self hsub) hclosed hmem).2
    linarith
  -- Find c ∈ Icc a b maximizing |u|
  obtain ⟨c, hc_mem, hc_max⟩ := isCompact_Icc.exists_isMaxOn (Set.nonempty_Icc.mpr hab.le)
    hu_cont.abs.continuousOn
  set M : ℝ := |u c|
  have hM_pos : 0 < M := by
    obtain ⟨x₀, hx₀, hux₀⟩ := hne
    exact lt_of_lt_of_le (abs_pos.mpr hux₀) (hc_max (Set.Ioo_subset_Icc_self hx₀))
  have hca : a < c := by
    refine lt_of_le_of_ne hc_mem.1 ?_
    rintro rfl
    simp [M, ha] at hM_pos
  have hcb : c < b := by
    refine lt_of_le_of_ne hc_mem.2 ?_
    rintro rfl
    simp [M, hb] at hM_pos
  -- FTC for f₁(t) = (t - a) * u'(t) - u(t) on [a, c]
  have hftc1 : ∫ t in a..c, (t - a) * deriv (deriv u) t = (c - a) * deriv u c - u c := by
    let f₁ : ℝ → ℝ := fun t => (t - a) * deriv u t - u t
    have hderiv : ∀ t ∈ Set.uIcc a c, HasDerivAt f₁ ((t - a) * deriv (deriv u) t) t := by
      intro t _
      have h1 : HasDerivAt (fun s => s - a) 1 t := (hasDerivAt_id t).sub_const a
      have h2 : HasDerivAt (deriv u) (deriv (deriv u) t) t := (hu1_diff t).hasDerivAt
      have h3 : HasDerivAt u (deriv u t) t := (hu_diff t).hasDerivAt
      convert (h1.mul h2).sub h3 using 1
      ring
    have hint : IntervalIntegrable (fun t => (t - a) * deriv (deriv u) t) MeasureTheory.volume a c :=
      ((continuous_id.sub continuous_const).mul hu2_cont).intervalIntegrable a c
    simpa [f₁, ha] using intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint
  -- FTC for f₂(t) = (b - t) * u'(t) + u(t) on [c, b]
  have hftc2 : ∫ t in c..b, (b - t) * deriv (deriv u) t = -((b - c) * deriv u c + u c) := by
    let f₂ : ℝ → ℝ := fun t => (b - t) * deriv u t + u t
    have hderiv : ∀ t ∈ Set.uIcc c b, HasDerivAt f₂ ((b - t) * deriv (deriv u) t) t := by
      intro t _
      have h1 : HasDerivAt (fun s => b - s) (-1) t := (hasDerivAt_id t).const_sub b
      have h2 : HasDerivAt (deriv u) (deriv (deriv u) t) t := (hu1_diff t).hasDerivAt
      have h3 : HasDerivAt u (deriv u t) t := (hu_diff t).hasDerivAt
      convert (h1.mul h2).add h3 using 1
      ring
    have hint : IntervalIntegrable (fun t => (b - t) * deriv (deriv u) t) MeasureTheory.volume c b :=
      ((continuous_const.sub continuous_id).mul hu2_cont).intervalIntegrable c b
    simpa [f₂, hb] using intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint
  -- Green's representation at c
  have hgreen : (b - a) * u c =
      (b - c) * (∫ t in a..c, (t - a) * (q t * u t)) +
      (c - a) * (∫ t in c..b, (b - t) * (q t * u t)) := by
    have hcomb : (b - a) * u c =
        -((b - c) * (∫ t in a..c, (t - a) * deriv (deriv u) t) +
          (c - a) * (∫ t in c..b, (b - t) * deriv (deriv u) t)) := by
      have h := congrArg₂ (fun x y => -((b - c) * x + (c - a) * y)) hftc1 hftc2
      linarith
    have heq1 : ∫ t in a..c, (t - a) * deriv (deriv u) t =
        -(∫ t in a..c, (t - a) * (q t * u t)) := by
      rw [← intervalIntegral.integral_neg]
      apply intervalIntegral.integral_congr
      intro t ht
      rw [Set.uIcc_of_le hca.le] at ht
      have hmem : t ∈ Set.Icc a b := ⟨ht.1, ht.2.trans hcb.le⟩
      dsimp only
      rw [hode_Icc t hmem]; ring
    have heq2 : ∫ t in c..b, (b - t) * deriv (deriv u) t =
        -(∫ t in c..b, (b - t) * (q t * u t)) := by
      rw [← intervalIntegral.integral_neg]
      apply intervalIntegral.integral_congr
      intro t ht
      rw [Set.uIcc_of_le hcb.le] at ht
      have hmem : t ∈ Set.Icc a b := ⟨hca.le.trans ht.1, ht.2⟩
      dsimp only
      rw [hode_Icc t hmem]; ring
    have h := congrArg₂ (fun x y => -((b - c) * x + (c - a) * y)) heq1 heq2
    linarith
  -- Integrability helpers
  have hq_abs_cont : ContinuousOn (fun t => |q t|) (Set.Icc a b) := hq.abs
  have hqu_cont : ContinuousOn (fun t => q t * u t) (Set.Icc a b) := hq.mul hu_cont.continuousOn
  have hi_q1 : IntervalIntegrable (fun t => |q t|) MeasureTheory.volume a c :=
    (hq_abs_cont.mono (Set.Icc_subset_Icc_right hcb.le)).intervalIntegrable_of_Icc hca.le
  have hi_q2 : IntervalIntegrable (fun t => |q t|) MeasureTheory.volume c b :=
    (hq_abs_cont.mono (Set.Icc_subset_Icc_left hca.le)).intervalIntegrable_of_Icc hcb.le
  have hi_g1 : IntervalIntegrable (fun t => (b - c) * (t - a) * |q t|) MeasureTheory.volume a c :=
    (((continuous_const.mul (continuous_id.sub continuous_const)).continuousOn.mul
      (hq_abs_cont.mono (Set.Icc_subset_Icc_right hcb.le)))).intervalIntegrable_of_Icc hca.le
  have hi_g2 : IntervalIntegrable (fun t => (c - a) * (b - t) * |q t|) MeasureTheory.volume c b :=
    (((continuous_const.mul (continuous_const.sub continuous_id)).continuousOn.mul
      (hq_abs_cont.mono (Set.Icc_subset_Icc_left hca.le)))).intervalIntegrable_of_Icc hcb.le
  -- Bound (b - a) ≤ ∫_a^c (b - c)(t - a)|q(t)| + ∫_c^b (c - a)(b - t)|q(t)|
  have hbound : b - a ≤
      (∫ t in a..c, (b - c) * (t - a) * |q t|) +
      (∫ t in c..b, (c - a) * (b - t) * |q t|) := by
    have hmul : (b - a) * M ≤
        M * ((∫ t in a..c, (b - c) * (t - a) * |q t|) +
             (∫ t in c..b, (c - a) * (b - t) * |q t|)) := by
      have habs : (b - a) * M = |(b - a) * u c| := by
        rw [abs_mul, abs_of_pos (sub_pos.mpr hab)]
      rw [habs, hgreen]
      calc |(b - c) * (∫ t in a..c, (t - a) * (q t * u t)) +
            (c - a) * (∫ t in c..b, (b - t) * (q t * u t))|
          ≤ |(b - c) * (∫ t in a..c, (t - a) * (q t * u t))| +
            |(c - a) * (∫ t in c..b, (b - t) * (q t * u t))| := abs_add_le _ _
        _ = (b - c) * |∫ t in a..c, (t - a) * (q t * u t)| +
            (c - a) * |∫ t in c..b, (b - t) * (q t * u t)| := by
              rw [abs_mul, abs_mul, abs_of_pos (sub_pos.mpr hcb), abs_of_pos (sub_pos.mpr hca)]
        _ ≤ (b - c) * (∫ t in a..c, |(t - a) * (q t * u t)|) +
            (c - a) * (∫ t in c..b, |(b - t) * (q t * u t)|) := by
              gcongr
              · exact intervalIntegral.abs_integral_le_integral_abs hca.le
              · exact intervalIntegral.abs_integral_le_integral_abs hcb.le
        _ ≤ (b - c) * (∫ t in a..c, (t - a) * |q t| * M) +
            (c - a) * (∫ t in c..b, (b - t) * |q t| * M) := by
              gcongr
              · refine intervalIntegral.integral_mono_on hca.le ?_ ?_ ?_
                · exact (((continuous_id.sub continuous_const).continuousOn.mul
                    (hqu_cont.mono (Set.Icc_subset_Icc_right hcb.le))).abs).intervalIntegrable_of_Icc hca.le
                · exact (((continuous_id.sub continuous_const).continuousOn.mul
                    (hq_abs_cont.mono (Set.Icc_subset_Icc_right hcb.le))).mul
                    continuousOn_const).intervalIntegrable_of_Icc hca.le
                · intro t ht
                  rw [abs_mul, abs_mul, abs_of_nonneg (sub_nonneg.mpr ht.1)]
                  have hle : |u t| ≤ M := hc_max ⟨ht.1, ht.2.trans hcb.le⟩
                  have hnn : 0 ≤ (t - a) * |q t| := mul_nonneg (sub_nonneg.mpr ht.1) (abs_nonneg _)
                  calc (t - a) * (|q t| * |u t|) = (t - a) * |q t| * |u t| := by ring
                    _ ≤ (t - a) * |q t| * M := mul_le_mul_of_nonneg_left hle hnn
              · refine intervalIntegral.integral_mono_on hcb.le ?_ ?_ ?_
                · exact (((continuous_const.sub continuous_id).continuousOn.mul
                    (hqu_cont.mono (Set.Icc_subset_Icc_left hca.le))).abs).intervalIntegrable_of_Icc hcb.le
                · exact (((continuous_const.sub continuous_id).continuousOn.mul
                    (hq_abs_cont.mono (Set.Icc_subset_Icc_left hca.le))).mul
                    continuousOn_const).intervalIntegrable_of_Icc hcb.le
                · intro t ht
                  rw [abs_mul, abs_mul, abs_of_nonneg (sub_nonneg.mpr ht.2)]
                  have hle : |u t| ≤ M := hc_max ⟨hca.le.trans ht.1, ht.2⟩
                  have hnn : 0 ≤ (b - t) * |q t| := mul_nonneg (sub_nonneg.mpr ht.2) (abs_nonneg _)
                  calc (b - t) * (|q t| * |u t|) = (b - t) * |q t| * |u t| := by ring
                    _ ≤ (b - t) * |q t| * M := mul_le_mul_of_nonneg_left hle hnn
        _ = M * ((∫ t in a..c, (b - c) * (t - a) * |q t|) +
                 (∫ t in c..b, (c - a) * (b - t) * |q t|)) := by
              rw [← intervalIntegral.integral_const_mul, ← intervalIntegral.integral_const_mul]
              rw [mul_add, ← intervalIntegral.integral_const_mul, ← intervalIntegral.integral_const_mul]
              congr 1 <;> apply intervalIntegral.integral_congr <;> intro t _ <;> ring
    nlinarith
  -- Show q is not identically 0 on [a, b]
  have hq_ne : ∃ x ∈ Set.Icc a b, q x ≠ 0 := by
    by_contra hall
    push Not at hall
    have hz1 : ∫ t in a..c, (b - c) * (t - a) * |q t| = 0 := by
      have : ∫ t in a..c, (b - c) * (t - a) * |q t| = ∫ _ in a..c, (0 : ℝ) := by
        apply intervalIntegral.integral_congr
        intro t ht
        rw [Set.uIcc_of_le hca.le] at ht
        simp [hall t ⟨ht.1, ht.2.trans hcb.le⟩]
      simpa using this
    have hz2 : ∫ t in c..b, (c - a) * (b - t) * |q t| = 0 := by
      have : ∫ t in c..b, (c - a) * (b - t) * |q t| = ∫ _ in c..b, (0 : ℝ) := by
        apply intervalIntegral.integral_congr
        intro t ht
        rw [Set.uIcc_of_le hcb.le] at ht
        simp [hall t ⟨hca.le.trans ht.1, ht.2⟩]
      simpa using this
    rw [hz1, hz2] at hbound
    linarith
  -- By continuity, find x₁ ∈ Ioo a c ∪ Ioo c b with |q x₁| > 0
  have hq_pos : ∃ x ∈ Set.Ioo a c ∪ Set.Ioo c b, 0 < |q x| := by
    obtain ⟨x₀, hx₀, hqx₀⟩ := hq_ne
    have hpos : 0 < |q x₀| := abs_pos.mpr hqx₀
    have hcont_at : ContinuousWithinAt (fun x => |q x|) (Set.Icc a b) x₀ := hq_abs_cont x₀ hx₀
    rw [Metric.continuousWithinAt_iff] at hcont_at
    obtain ⟨δ, hδ, hball⟩ := hcont_at |q x₀| hpos
    have hne_pt : ∀ x ∈ Set.Icc a b, dist x x₀ < δ → 0 < |q x| := by
      intro x hx hdx
      have h := hball hx hdx
      rw [Real.dist_eq] at h
      linarith [(abs_lt.mp h).1]
    by_cases h1 : x₀ ≤ c
    · by_cases h2 : x₀ = a
      · let t := min ((a + c) / 2) (a + δ / 2)
        refine ⟨t, Or.inl ⟨?_, ?_⟩, hne_pt t ⟨?_, ?_⟩ ?_⟩
        · exact lt_min (by linarith) (by linarith)
        · exact (min_le_left _ _).trans_lt (by linarith)
        · exact le_min (by linarith) (by linarith)
        · exact (min_le_left _ _).trans (by linarith)
        · rw [h2, Real.dist_eq, abs_of_pos (by linarith [lt_min (show a < (a + c) / 2 by linarith) (show a < a + δ / 2 by linarith)])]
          linarith [min_le_right ((a + c) / 2) (a + δ / 2)]
      · by_cases h3 : x₀ = c
        · let t := max ((a + c) / 2) (c - δ / 2)
          refine ⟨t, Or.inl ⟨?_, ?_⟩, hne_pt t ⟨?_, ?_⟩ ?_⟩
          · exact (show a < (a + c) / 2 by linarith).trans_le (le_max_left _ _)
          · exact max_lt (by linarith) (by linarith)
          · exact (show a ≤ (a + c) / 2 by linarith).trans (le_max_left _ _)
          · exact (max_le (by linarith) (by linarith)).trans hcb.le
          · rw [h3, Real.dist_eq, abs_of_neg (by linarith [max_lt (show (a + c) / 2 < c by linarith) (show c - δ / 2 < c by linarith)])]
            linarith [le_max_right ((a + c) / 2) (c - δ / 2)]
        · exact ⟨x₀, Or.inl ⟨lt_of_le_of_ne hx₀.1 (Ne.symm h2), lt_of_le_of_ne h1 h3⟩, hpos⟩
    · push Not at h1
      by_cases h2 : x₀ = b
      · let t := max ((c + b) / 2) (b - δ / 2)
        refine ⟨t, Or.inr ⟨?_, ?_⟩, hne_pt t ⟨?_, ?_⟩ ?_⟩
        · exact (show c < (c + b) / 2 by linarith).trans_le (le_max_left _ _)
        · exact max_lt (by linarith) (by linarith)
        · exact hca.le.trans ((show c ≤ (c + b) / 2 by linarith).trans (le_max_left _ _))
        · exact max_le (by linarith) (by linarith)
        · rw [h2, Real.dist_eq, abs_of_neg (by linarith [max_lt (show (c + b) / 2 < b by linarith) (show b - δ / 2 < b by linarith)])]
          linarith [le_max_right ((c + b) / 2) (b - δ / 2)]
      · exact ⟨x₀, Or.inr ⟨h1, lt_of_le_of_ne hx₀.2 h2⟩, hpos⟩
  -- Pointwise Green's bound: (b - c)(c - a) ≤ (b - a)^2 / 4
  set K : ℝ := (b - a) ^ 2 / 4
  have hK_bound : (b - c) * (c - a) ≤ K := by
    have : 0 ≤ ((b - c) - (c - a)) ^ 2 := sq_nonneg _
    dsimp [K]
    nlinarith
  have hle1 : ∫ t in a..c, (b - c) * (t - a) * |q t| ≤ ∫ t in a..c, K * |q t| := by
    refine intervalIntegral.integral_mono_on hca.le hi_g1 (hi_q1.const_mul K) ?_
    intro t ht
    refine mul_le_mul_of_nonneg_right ?_ (abs_nonneg _)
    calc (b - c) * (t - a) ≤ (b - c) * (c - a) :=
          mul_le_mul_of_nonneg_left (by linarith [ht.2]) (sub_nonneg.mpr hcb.le)
      _ ≤ K := hK_bound
  have hle2 : ∫ t in c..b, (c - a) * (b - t) * |q t| ≤ ∫ t in c..b, K * |q t| := by
    refine intervalIntegral.integral_mono_on hcb.le hi_g2 (hi_q2.const_mul K) ?_
    intro t ht
    refine mul_le_mul_of_nonneg_right ?_ (abs_nonneg _)
    calc (c - a) * (b - t) ≤ (c - a) * (b - c) :=
          mul_le_mul_of_nonneg_left (by linarith [ht.1]) (sub_nonneg.mpr hca.le)
      _ = (b - c) * (c - a) := by ring
      _ ≤ K := hK_bound
  have hstrict : (∫ t in a..c, (b - c) * (t - a) * |q t|) +
      (∫ t in c..b, (c - a) * (b - t) * |q t|) <
      (∫ t in a..c, K * |q t|) + (∫ t in c..b, K * |q t|) := by
    rcases hq_pos with ⟨x₁, hx₁ | hx₁, hqx₁⟩
    · refine add_lt_add_of_lt_of_le ?_ hle2
      have hdiff_pos : 0 < ∫ t in a..c, (K * |q t| - (b - c) * (t - a) * |q t|) := by
        refine intervalIntegral.integral_pos hca ?_ ?_ ⟨x₁, Set.Ioo_subset_Icc_self hx₁, ?_⟩
        · exact (continuousOn_const.mul (hq_abs_cont.mono (Set.Icc_subset_Icc_right hcb.le))).sub
            ((continuous_const.mul (continuous_id.sub continuous_const)).continuousOn.mul
              (hq_abs_cont.mono (Set.Icc_subset_Icc_right hcb.le)))
        · intro t ht
          have ht' : (b - c) * (t - a) ≤ K :=
            (mul_le_mul_of_nonneg_left (by linarith [ht.2]) (sub_nonneg.mpr hcb.le)).trans hK_bound
          nlinarith [abs_nonneg (q t)]
        · have hlt : (b - c) * (x₁ - a) < (b - c) * (c - a) :=
            mul_lt_mul_of_pos_left (by linarith [hx₁.2]) (sub_pos.mpr hcb)
          nlinarith
      rw [intervalIntegral.integral_sub (hi_q1.const_mul K) hi_g1] at hdiff_pos
      linarith
    · refine add_lt_add_of_le_of_lt hle1 ?_
      have hdiff_pos : 0 < ∫ t in c..b, (K * |q t| - (c - a) * (b - t) * |q t|) := by
        refine intervalIntegral.integral_pos hcb ?_ ?_ ⟨x₁, Set.Ioo_subset_Icc_self hx₁, ?_⟩
        · exact (continuousOn_const.mul (hq_abs_cont.mono (Set.Icc_subset_Icc_left hca.le))).sub
            ((continuous_const.mul (continuous_const.sub continuous_id)).continuousOn.mul
              (hq_abs_cont.mono (Set.Icc_subset_Icc_left hca.le)))
        · intro t ht
          have ht' : (c - a) * (b - t) ≤ K :=
            (mul_le_mul_of_nonneg_left (by linarith [ht.1] : b - t ≤ b - c) (sub_nonneg.mpr hca.le)).trans
              (by rw [mul_comm]; exact hK_bound)
          nlinarith [abs_nonneg (q t)]
        · have hlt : (c - a) * (b - x₁) < (c - a) * (b - c) :=
            mul_lt_mul_of_pos_left (by linarith [hx₁.1]) (sub_pos.mpr hca)
          nlinarith
      rw [intervalIntegral.integral_sub (hi_q2.const_mul K) hi_g2] at hdiff_pos
      linarith
  have hsum : (∫ t in a..c, K * |q t|) + (∫ t in c..b, K * |q t|) = K * ∫ t in a..b, |q t| := by
    rw [intervalIntegral.integral_const_mul, intervalIntegral.integral_const_mul, ← mul_add,
      intervalIntegral.integral_add_adjacent_intervals hi_q1 hi_q2]
  rw [hsum] at hstrict
  have hlt : b - a < K * ∫ t in a..b, |q t| := hbound.trans_lt hstrict
  dsimp [K] at hlt
  have hba_pos : 0 < b - a := sub_pos.mpr hab
  nlinarith
