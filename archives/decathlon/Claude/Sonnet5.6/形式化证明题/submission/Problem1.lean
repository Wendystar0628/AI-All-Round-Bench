import Mathlib.Analysis.Calculus.Deriv.MeanValue
import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.Topology.Order.Compact

open Set MeasureTheory intervalIntegral Filter Topology

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  have huc : Continuous u := hu.continuous
  have hud : Differentiable ℝ u := hu.differentiable (by norm_num)
  have hu1 : ContDiff ℝ 1 (deriv u) := by
    have h2 : ContDiff ℝ (1 + 1) u := by simpa [one_add_one_eq_two] using hu
    exact (contDiff_succ_iff_deriv.mp h2).2.2
  have hdd : Differentiable ℝ (deriv u) := hu1.differentiable (by norm_num)
  have hddc : Continuous (deriv (deriv u)) := hu1.continuous_deriv le_rfl
  obtain ⟨c, hc, hmax⟩ := isCompact_Icc.exists_isMaxOn (s := Icc a b)
    (nonempty_Icc.mpr hab.le) (huc.abs.continuousOn)
  set M := |u c| with hM
  have hMmax : ∀ x ∈ Icc a b, |u x| ≤ M := fun x hx => hmax hx
  have hMpos : 0 < M := by
    obtain ⟨x, hx, hxne⟩ := hne
    exact lt_of_lt_of_le (abs_pos.mpr hxne) (hMmax x (Ioo_subset_Icc_self hx))
  have hac : a < c := by
    rcases hc.1.lt_or_eq with h | h
    · exact h
    · exfalso
      rw [hM, ← h, ha, abs_zero] at hMpos
      exact lt_irrefl _ hMpos
  have hcb : c < b := by
    rcases hc.2.lt_or_eq with h | h
    · exact h
    · exfalso
      rw [hM, h, hb, abs_zero] at hMpos
      exact lt_irrefl _ hMpos
  obtain ⟨α, hα, hαd⟩ := exists_deriv_eq_slope u hac huc.continuousOn hud.differentiableOn
  obtain ⟨β, hβ, hβd⟩ := exists_deriv_eq_slope u hcb huc.continuousOn hud.differentiableOn
  have hαβ : α < β := hα.2.trans hβ.1
  have hsub : Icc α β ⊆ Ioo a b := fun x hx =>
    ⟨lt_of_lt_of_le hα.1 hx.1, lt_of_le_of_lt hx.2 hβ.2⟩
  have hftc : ∫ x in α..β, deriv (deriv u) x = deriv u β - deriv u α :=
    integral_deriv_eq_sub (fun x _ => hdd x) (hddc.intervalIntegrable _ _)
  have hcongr : ∫ x in α..β, deriv (deriv u) x = ∫ x in α..β, -(q x * u x) := by
    apply integral_congr
    intro x hx
    rw [uIcc_of_le hαβ.le] at hx
    have := hode x (hsub hx)
    show deriv (deriv u) x = -(q x * u x)
    linarith
  have hqu : ContinuousOn (fun x => |q x * u x|) (Icc a b) := (hq.mul huc.continuousOn).abs
  have hquint : IntervalIntegrable (fun x => |q x * u x|) volume a b :=
    hqu.intervalIntegrable_of_Icc hab.le
  have key : M * (1 / (c - a) + 1 / (b - c)) ≤ ∫ x in a..b, |q x * u x| := by
    have h1 : deriv u β - deriv u α = -(u c * (1 / (c - a) + 1 / (b - c))) := by
      rw [hαd, hβd, ha, hb]
      ring
    have hpos : 0 < 1 / (c - a) + 1 / (b - c) := by
      have h3 : 0 < c - a := sub_pos.mpr hac
      have h4 : 0 < b - c := sub_pos.mpr hcb
      positivity
    calc M * (1 / (c - a) + 1 / (b - c))
        = |deriv u β - deriv u α| := by
          rw [h1, abs_neg, abs_mul, abs_of_pos hpos, hM]
      _ = |∫ x in α..β, -(q x * u x)| := by rw [← hftc, hcongr]
      _ ≤ ∫ x in α..β, |-(q x * u x)| := abs_integral_le_integral_abs hαβ.le
      _ = ∫ x in α..β, |q x * u x| := by simp only [abs_neg]
      _ ≤ ∫ x in a..b, |q x * u x| :=
          integral_mono_interval hα.1.le hαβ.le hβ.2.le
            (Eventually.of_forall fun x => abs_nonneg _) hquint
  have hpos : 0 < 1 / (c - a) + 1 / (b - c) := by
    have h3 : 0 < c - a := sub_pos.mpr hac
    have h4 : 0 < b - c := sub_pos.mpr hcb
    positivity
  have hex : ∃ x ∈ Icc a b, |q x * u x| < M * |q x| := by
    by_contra hcon
    push Not at hcon
    have heq : ∀ x ∈ Icc a b, q x ≠ 0 → |u x| = M := by
      intro x hx hqx
      refine le_antisymm (hMmax x hx) ?_
      have h1 := hcon x hx
      rw [abs_mul, mul_comm M] at h1
      exact le_of_mul_le_mul_left h1 (abs_pos.mpr hqx)
    have hq0 : ∀ x ∈ Ioo a b, q x = 0 := by
      intro x hx
      by_contra hqx
      have hux : |u x| = M := heq x (Ioo_subset_Icc_self hx) hqx
      have huxne : u x ≠ 0 := by
        intro h
        rw [h, abs_zero] at hux
        exact hMpos.ne hux
      have hqat : ContinuousAt q x := hq.continuousAt (Icc_mem_nhds hx.1 hx.2)
      have hev1 : ∀ᶠ y in 𝓝 x, q y ≠ 0 := hqat.eventually_ne hqx
      have hev2 : ∀ᶠ y in 𝓝 x, 0 < u y * u x := by
        have : ContinuousAt (fun y => u y * u x) x := (huc.mul continuous_const).continuousAt
        exact this.eventually (lt_mem_nhds (mul_self_pos.mpr huxne))
      have hev3 : ∀ᶠ y in 𝓝 x, y ∈ Icc a b := Icc_mem_nhds hx.1 hx.2
      have hconst : u =ᶠ[𝓝 x] fun _ => u x := by
        filter_upwards [hev1, hev2, hev3] with y h1 h2 h3
        have h4 : |u y| = |u x| := by rw [heq y h3 h1, hux]
        rcases abs_eq_abs.mp h4 with h | h
        · exact h
        · exfalso
          rw [h] at h2
          nlinarith [mul_self_nonneg (u x)]
      have hd1 : deriv u =ᶠ[𝓝 x] fun _ => (0 : ℝ) := by
        have := hconst.deriv
        simpa using this
      have hd2 : deriv (deriv u) x = 0 := by
        rw [hd1.deriv_eq]
        simp
      have := hode x hx
      rw [hd2, zero_add] at this
      rcases mul_eq_zero.mp this with h | h
      · exact hqx h
      · exact huxne h
    have hzero : ∫ x in a..b, |q x * u x| = 0 := by
      rw [integral_of_le hab.le, integral_Ioc_eq_integral_Ioo]
      apply setIntegral_eq_zero_of_forall_eq_zero
      intro x hx
      simp [hq0 x hx]
    rw [hzero] at key
    exact absurd key (not_le.mpr (mul_pos hMpos hpos))
  have hstrict : ∫ x in a..b, |q x * u x| < ∫ x in a..b, M * |q x| := by
    refine integral_lt_integral_of_continuousOn_of_le_of_exists_lt hab hqu
      (continuousOn_const.mul hq.abs) (fun x hx => ?_) hex
    rw [abs_mul, mul_comm M]
    exact mul_le_mul_of_nonneg_left (hMmax x (Ioc_subset_Icc_self hx)) (abs_nonneg _)
  rw [intervalIntegral.integral_const_mul] at hstrict
  have h4 : 4 ≤ (b - a) * (1 / (c - a) + 1 / (b - c)) := by
    have h5 : 0 < c - a := sub_pos.mpr hac
    have h6 : 0 < b - c := sub_pos.mpr hcb
    have h7 : (b - a) * (1 / (c - a) + 1 / (b - c)) = (b - a) ^ 2 / ((c - a) * (b - c)) := by
      field_simp
      ring
    rw [h7, le_div_iff₀ (mul_pos h5 h6)]
    nlinarith [sq_nonneg ((c - a) - (b - c))]
  have h8 : M * 4 < M * ((b - a) * ∫ x in a..b, |q x|) := by
    calc M * 4 ≤ M * ((b - a) * (1 / (c - a) + 1 / (b - c))) :=
          mul_le_mul_of_nonneg_left h4 hMpos.le
      _ = (b - a) * (M * (1 / (c - a) + 1 / (b - c))) := by ring
      _ ≤ (b - a) * ∫ x in a..b, |q x * u x| :=
          mul_le_mul_of_nonneg_left key (sub_pos.mpr hab).le
      _ < (b - a) * (M * ∫ x in a..b, |q x|) :=
          mul_lt_mul_of_pos_left hstrict (sub_pos.mpr hab)
      _ = M * ((b - a) * ∫ x in a..b, |q x|) := by ring
  exact lt_of_mul_lt_mul_left h8 hMpos.le
