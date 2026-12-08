import Mathlib.Analysis.Calculus.MeanValue
import Mathlib.Analysis.Calculus.Deriv.MeanValue
import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.Analysis.Calculus.Deriv.Pow
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus

open Set

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  -- basic regularity
  have hu1 : ContDiff ℝ 1 (deriv u) := by
    have h2 : ContDiff ℝ (1 + 1) u := by
      have : ((1 : WithTop ℕ∞) + 1) = 2 := by norm_num
      rw [this]; exact hu
    exact h2.deriv'
  have hud : Differentiable ℝ u := hu.differentiable (by norm_num)
  have hu'd : Differentiable ℝ (deriv u) := hu1.differentiable one_ne_zero
  have hu''c : Continuous (deriv (deriv u)) := hu1.continuous_deriv le_rfl
  have huc : Continuous u := hu.continuous
  have hu'c : Continuous (deriv u) := hu1.continuous
  obtain ⟨x0, hx0, hux0⟩ := hne
  -- maximum of |u|
  obtain ⟨c0, hc0, hc0max⟩ := isCompact_Icc.exists_isMaxOn (nonempty_Icc.mpr hab.le)
    (huc.abs.continuousOn (s := Icc a b))
  set M := |u c0| with hM
  have hMmax : ∀ x ∈ Icc a b, |u x| ≤ M := fun x hx => hc0max hx
  have hMpos : 0 < M :=
    lt_of_lt_of_le (abs_pos.mpr hux0) (hMmax x0 (Ioo_subset_Icc_self hx0))
  -- first maximum point
  have hKc : IsCompact (Icc a b ∩ (fun x => |u x|) ⁻¹' {M}) :=
    isCompact_Icc.inter_right (isClosed_singleton.preimage huc.abs)
  have hKne : (Icc a b ∩ (fun x => |u x|) ⁻¹' {M}).Nonempty := ⟨c0, hc0, rfl⟩
  obtain ⟨c, hcK, hcleast⟩ := hKc.exists_isLeast hKne
  have hcI : c ∈ Icc a b := hcK.1
  have hcM : |u c| = M := hcK.2
  have hac : a < c := by
    rcases eq_or_lt_of_le hcI.1 with h | h
    · exfalso; rw [← h, ha, abs_zero] at hcM; exact hMpos.ne hcM
    · exact h
  have hcb : c < b := by
    rcases eq_or_lt_of_le hcI.2 with h | h
    · exfalso; rw [h, hb, abs_zero] at hcM; exact hMpos.ne hcM
    · exact h
  have hlt : ∀ x ∈ Ico a c, |u x| < M := by
    intro x hx
    have hxI : x ∈ Icc a b := ⟨hx.1, (hx.2.trans hcb).le⟩
    refine lt_of_le_of_ne (hMmax x hxI) fun h => ?_
    exact absurd (hcleast ⟨hxI, h⟩) (not_le.mpr hx.2)
  have huc0 : u c ≠ 0 := by
    intro h; rw [h, abs_zero] at hcM; exact hMpos.ne hcM
  have hdc : deriv u c = 0 := by
    have hloc : IsLocalMax (fun x => u x ^ 2) c := by
      have : Icc a b ∈ nhds c := Icc_mem_nhds hac hcb
      filter_upwards [this] with x hx
      have h1 := hMmax x hx
      rw [← hcM] at h1
      exact sq_le_sq.mpr h1
    have hder : HasDerivAt (fun x => u x ^ 2) (2 * u c ^ 1 * deriv u c) c := by
      have h := (hud c).hasDerivAt.pow 2
      exact h
    have h0 := hloc.hasDerivAt_eq_zero hder
    simpa [huc0] using h0
  -- the ODE gives |u''| = |q| |u| on (a,b)
  have hode' : ∀ x ∈ Ioo a b, |deriv (deriv u) x| = |q x| * |u x| := by
    intro x hx
    have h1 : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hx]
    rw [h1, abs_neg, abs_mul]
  -- mean value points
  obtain ⟨ξ1, hξ1, hξ1d⟩ := exists_deriv_eq_slope u hac huc.continuousOn hud.differentiableOn
  obtain ⟨ξ2, hξ2, hξ2d⟩ := exists_deriv_eq_slope u hcb huc.continuousOn hud.differentiableOn
  rw [ha, sub_zero] at hξ1d
  rw [hb, zero_sub] at hξ2d
  -- left part : strict inequality
  have hint1 : ∫ x in ξ1..c, deriv (deriv u) x = deriv u c - deriv u ξ1 :=
    intervalIntegral.integral_deriv_eq_sub (fun x _ => hu'd x) (hu''c.intervalIntegrable _ _)
  have hint2 : ∫ x in c..ξ2, deriv (deriv u) x = deriv u ξ2 - deriv u c :=
    intervalIntegral.integral_deriv_eq_sub (fun x _ => hu'd x) (hu''c.intervalIntegrable _ _)
  have hca : 0 < c - a := sub_pos.mpr hac
  have hbc : 0 < b - c := sub_pos.mpr hcb
  have hsub1 : Icc ξ1 c ⊆ Icc a b := Icc_subset_Icc hξ1.1.le hcb.le
  have hsub2 : Icc c ξ2 ⊆ Icc a b := Icc_subset_Icc hac.le hξ2.2.le
  have hqabs : ContinuousOn (fun x => |q x|) (Icc a b) := hq.abs
  have hL1 : M / (c - a) ≤ ∫ x in ξ1..c, |deriv (deriv u) x| := by
    have h1 := intervalIntegral.abs_integral_le_integral_abs (f := deriv (deriv u))
      (μ := MeasureTheory.volume) hξ1.2.le
    rw [hint1, hdc, hξ1d, zero_sub, abs_neg, abs_div, hcM, abs_of_pos hca] at h1
    exact h1
  have hL2 : (∫ x in ξ1..c, |deriv (deriv u) x|) < ∫ x in ξ1..c, M * |q x| := by
    apply intervalIntegral.integral_lt_integral_of_continuousOn_of_le_of_exists_lt hξ1.2
      hu''c.abs.continuousOn ((continuousOn_const.mul hqabs).mono hsub1)
    · intro x hx
      have hxI : x ∈ Ioo a b := ⟨hξ1.1.trans hx.1, lt_of_le_of_lt hx.2 hcb⟩
      rw [hode' x hxI, mul_comm]
      exact mul_le_mul_of_nonneg_right (hMmax x (Ioo_subset_Icc_self hxI)) (abs_nonneg _)
    · obtain ⟨η, hη, hηd⟩ := exists_deriv_eq_slope (deriv u) hξ1.2 hu'c.continuousOn
        hu'd.differentiableOn
      have hηI : η ∈ Ioo a b := ⟨hξ1.1.trans hη.1, hη.2.trans hcb⟩
      refine ⟨η, Ioo_subset_Icc_self hη, ?_⟩
      have hne0 : deriv (deriv u) η ≠ 0 := by
        rw [hηd, hdc, hξ1d, zero_sub]
        have : 0 < c - ξ1 := sub_pos.mpr hξ1.2
        exact div_ne_zero (neg_ne_zero.mpr (div_ne_zero huc0 hca.ne')) this.ne'
      have hqη : 0 < |q η| := by
        rw [abs_pos]
        intro h0
        apply hne0
        have := hode η hηI
        rw [h0, zero_mul, add_zero] at this
        exact this
      rw [hode' η hηI, mul_comm]
      exact mul_lt_mul_of_pos_right (hlt η ⟨(hξ1.1.trans hη.1).le, hη.2⟩) hqη
  have hR1 : M / (b - c) ≤ ∫ x in c..ξ2, |deriv (deriv u) x| := by
    have h1 := intervalIntegral.abs_integral_le_integral_abs (f := deriv (deriv u))
      (μ := MeasureTheory.volume) hξ2.1.le
    rw [hint2, hdc, hξ2d, sub_zero, abs_div, abs_neg, hcM, abs_of_pos hbc] at h1
    exact h1
  have hR2 : (∫ x in c..ξ2, |deriv (deriv u) x|) ≤ ∫ x in c..ξ2, M * |q x| := by
    apply intervalIntegral.integral_mono_on hξ2.1.le
      (hu''c.abs.intervalIntegrable _ _)
    · apply ContinuousOn.intervalIntegrable
      rw [uIcc_of_le hξ2.1.le]
      exact (continuousOn_const.mul hqabs).mono hsub2
    · intro x hx
      by_cases hxc : x = c
      · have hxI : x ∈ Ioo a b := by rw [hxc]; exact ⟨hac, hcb⟩
        rw [hode' x hxI, mul_comm]
        exact mul_le_mul_of_nonneg_right (hMmax x (Ioo_subset_Icc_self hxI)) (abs_nonneg _)
      · have hxI : x ∈ Ioo a b :=
          ⟨hac.trans_le hx.1, lt_of_le_of_lt hx.2 hξ2.2⟩
        rw [hode' x hxI, mul_comm]
        exact mul_le_mul_of_nonneg_right (hMmax x (Ioo_subset_Icc_self hxI)) (abs_nonneg _)
  -- integrals of |q|
  have hi1 : IntervalIntegrable (fun x => |q x|) MeasureTheory.volume ξ1 c := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hξ1.2.le]
    exact hqabs.mono hsub1
  have hi2 : IntervalIntegrable (fun x => |q x|) MeasureTheory.volume c ξ2 := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hξ2.1.le]
    exact hqabs.mono hsub2
  have hiab : IntervalIntegrable (fun x => |q x|) MeasureTheory.volume a b := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hab.le]
    exact hqabs
  have hadd : (∫ x in ξ1..c, |q x|) + ∫ x in c..ξ2, |q x| = ∫ x in ξ1..ξ2, |q x| :=
    intervalIntegral.integral_add_adjacent_intervals hi1 hi2
  have hmono : (∫ x in ξ1..ξ2, |q x|) ≤ ∫ x in a..b, |q x| := by
    apply intervalIntegral.integral_mono_interval hξ1.1.le (hξ1.2.trans hξ2.1).le hξ2.2.le
      _ hiab
    exact Filter.Eventually.of_forall fun x => abs_nonneg _
  have e1 : (∫ x in ξ1..c, M * |q x|) = M * ∫ x in ξ1..c, |q x| :=
    intervalIntegral.integral_const_mul _ _
  have e2 : (∫ x in c..ξ2, M * |q x|) = M * ∫ x in c..ξ2, |q x| :=
    intervalIntegral.integral_const_mul _ _
  have k1 : 1 / (c - a) < ∫ x in ξ1..c, |q x| := by
    have h : M / (c - a) < M * ∫ x in ξ1..c, |q x| := by
      rw [← e1]; exact lt_of_le_of_lt hL1 hL2
    rw [div_eq_mul_one_div] at h
    exact lt_of_mul_lt_mul_left h hMpos.le
  have k2 : 1 / (b - c) ≤ ∫ x in c..ξ2, |q x| := by
    have h : M / (b - c) ≤ M * ∫ x in c..ξ2, |q x| := by
      rw [← e2]; exact le_trans hR1 hR2
    rw [div_eq_mul_one_div] at h
    exact le_of_mul_le_mul_left h hMpos
  have k3 : 1 / (c - a) + 1 / (b - c) < ∫ x in a..b, |q x| := by linarith
  have hba : 0 < b - a := sub_pos.mpr hab
  have k4 : 4 ≤ (b - a) * (1 / (c - a) + 1 / (b - c)) := by
    have : (b - a) * (1 / (c - a) + 1 / (b - c)) = (b - a) ^ 2 / ((c - a) * (b - c)) := by
      field_simp
      ring
    rw [this, le_div_iff₀ (mul_pos hca hbc)]
    nlinarith [sq_nonneg ((c - a) - (b - c))]
  calc (4 : ℝ) ≤ (b - a) * (1 / (c - a) + 1 / (b - c)) := k4
    _ < (b - a) * ∫ x in a..b, |q x| := mul_lt_mul_of_pos_left k3 hba

