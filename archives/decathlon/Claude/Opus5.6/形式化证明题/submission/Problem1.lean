import Mathlib.Tactic
import Mathlib.Analysis.Calculus.Deriv.MeanValue
import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.Deriv.Pow
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus

open Set MeasureTheory

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  have hu0 : Continuous u := hu.continuous
  have hud : Differentiable ℝ u := hu.differentiable (by norm_num)
  have hu1 : ContDiff ℝ 1 (deriv u) := by
    have : ContDiff ℝ (1+1) u := by norm_num; exact hu
    exact (contDiff_succ_iff_deriv.1 this).2.2
  have hu1d : Differentiable ℝ (deriv u) := hu1.differentiable (by norm_num)
  have hu2 : Continuous (deriv (deriv u)) := hu1.continuous_deriv (by norm_num)
  obtain ⟨c, hc, hmax⟩ := isCompact_Icc.exists_isMaxOn (nonempty_Icc.2 hab.le)
    (hu0.abs.continuousOn (s := Icc a b))
  have hmax' : ∀ x ∈ Icc a b, |u x| ≤ |u c| := fun x hx => hmax hx
  obtain ⟨x0, hx0, hx0'⟩ := hne
  have hM : 0 < |u c| := lt_of_lt_of_le (abs_pos.2 hx0') (hmax' x0 (Ioo_subset_Icc_self hx0))
  have huc : u c ≠ 0 := abs_pos.1 hM
  have hac : a < c := lt_of_le_of_ne hc.1 (by rintro rfl; exact huc ha)
  have hcb : c < b := lt_of_le_of_ne hc.2 (by rintro rfl; exact huc hb)
  -- interior points where |u| is maximal have zero derivative
  have hcrit : ∀ x ∈ Ioo a b, |u x| = |u c| → deriv u x = 0 := by
    intro x hx hxM
    have hm : IsLocalMax (fun y => (u y)^2) x := by
      filter_upwards [Ioo_mem_nhds hx.1 hx.2] with y hy
      have := hmax' y (Ioo_subset_Icc_self hy)
      rw [← hxM] at this
      exact sq_le_sq.2 this
    have h1 : HasDerivAt (fun y => (u y)^2) (2 * u x * deriv u x) x := by
      have := (hud x).hasDerivAt.fun_pow 2
      simpa using this
    have h2 := hm.hasDerivAt_eq_zero h1
    have h3 : u x ≠ 0 := by
      intro h; rw [h] at hxM; rw [abs_zero] at hxM; exact hM.ne hxM
    simpa [h3] using h2
  obtain ⟨s, hs, hs'⟩ := exists_deriv_eq_slope u hac hu0.continuousOn hud.differentiableOn
  obtain ⟨t, ht, ht'⟩ := exists_deriv_eq_slope u hcb hu0.continuousOn hud.differentiableOn
  have hst : s < t := hs.2.trans ht.1
  have hqI : IntervalIntegrable (fun x => |q x|) volume a b := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hab.le]; exact hq.abs
  have hquc : ContinuousOn (fun x => |q x| * |u x|) (Icc a b) := hq.abs.mul hu0.abs.continuousOn
  have hquI : IntervalIntegrable (fun x => |q x| * |u x|) volume a b := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hab.le]; exact hquc
  have hftc : ∫ x in s..t, deriv (deriv u) x = deriv u t - deriv u s :=
    intervalIntegral.integral_deriv_eq_sub (fun x _ => hu1d x) (hu2.intervalIntegrable _ _)
  have hsub : Icc s t ⊆ Ioo a b := fun x hx => ⟨hs.1.trans_le hx.1, hx.2.trans_lt ht.2⟩
  have h1 : |deriv u t - deriv u s| ≤ ∫ x in s..t, |q x| * |u x| := by
    rw [← hftc]
    refine (intervalIntegral.abs_integral_le_integral_abs hst.le).trans (le_of_eq ?_)
    apply intervalIntegral.integral_congr
    intro x hx
    rw [uIcc_of_le hst.le] at hx
    have := hode x (hsub hx)
    have h : deriv (deriv u) x = - (q x * u x) := by linarith
    simp only [h, abs_neg, abs_mul]
  have h2 : ∫ x in s..t, |q x| * |u x| ≤ ∫ x in a..b, |q x| * |u x| := by
    apply intervalIntegral.integral_mono_interval hs.1.le hst.le ht.2.le _ hquI
    exact Filter.Eventually.of_forall (fun x => by positivity)
  have h3 : ∫ x in a..b, |q x| * |u x| < ∫ x in a..b, |q x| * |u c| := by
    apply intervalIntegral.integral_lt_integral_of_continuousOn_of_le_of_exists_lt hab hquc
      (hq.abs.mul continuousOn_const)
    · intro x hx
      exact mul_le_mul_of_nonneg_left (hmax' x (Ioc_subset_Icc_self hx)) (abs_nonneg _)
    · by_contra hcon
      push Not at hcon
      have hz : ∀ x ∈ Ioo a b, deriv u x * deriv (deriv u) x = 0 := by
        intro x hx
        have h := hcon x (Ioo_subset_Icc_self hx)
        by_cases hqx : q x = 0
        · have := hode x hx
          rw [hqx] at this
          have : deriv (deriv u) x = 0 := by linarith
          rw [this, mul_zero]
        · have h4 : |u c| ≤ |u x| := le_of_mul_le_mul_left h (abs_pos.2 hqx)
          rw [hcrit x hx (le_antisymm (hmax' x (Ioo_subset_Icc_self hx)) h4), zero_mul]
      have hder : ∀ x, HasDerivAt (fun y => (deriv u y)^2) (2 * deriv u x * deriv (deriv u) x) x := by
        intro x
        have := (hu1d x).hasDerivAt.fun_pow 2
        simpa using this
      have hconst : ∀ x ∈ Icc a c, deriv u x = 0 := by
        intro x hx
        have hc0 := hcrit c ⟨hac, hcb⟩ rfl
        rcases eq_or_lt_of_le hx.2 with h | h
        · rw [h]; exact hc0
        obtain ⟨y, hy, hy'⟩ := exists_hasDerivAt_eq_slope (fun y => (deriv u y)^2) _ h
          (hu1.continuous.pow 2).continuousOn (fun x _ => hder x)
        have := hz y ⟨hx.1.trans_lt hy.1, hy.2.trans hcb⟩
        rw [mul_assoc, this, mul_zero, hc0, eq_comm, div_eq_zero_iff] at hy'
        rcases hy' with h | h
        · nlinarith [pow_eq_zero_iff (n := 2) two_ne_zero |>.1 (by linarith : (deriv u x)^2 = 0)]
        · linarith
      obtain ⟨y, hy, hy'⟩ := exists_deriv_eq_slope u hac hu0.continuousOn hud.differentiableOn
      rw [hconst y (Ioo_subset_Icc_self hy), ha, eq_comm, div_eq_zero_iff] at hy'
      rcases hy' with h | h
      · exact huc (by linarith)
      · linarith
  rw [intervalIntegral.integral_mul_const] at h3
  have h4 : 4 * |u c| ≤ (b - a) * |deriv u t - deriv u s| := by
    rw [ht', hs', ha, hb]
    have e : (0 - u c) / (b - c) - (u c - 0) / (c - a) = - (u c * ((b - a) / ((c - a) * (b - c)))) := by
      have : b - c ≠ 0 := by linarith
      have : c - a ≠ 0 := by linarith
      field_simp; ring
    have h5 : 0 < (c - a) * (b - c) := mul_pos (by linarith) (by linarith)
    rw [e, abs_neg, abs_mul, abs_of_nonneg (div_nonneg (by linarith) h5.le : 0 ≤ (b - a) / ((c - a) * (b - c)))]
    have h6 : 4 ≤ (b - a) * ((b - a) / ((c - a) * (b - c))) := by
      rw [← mul_div_assoc, le_div_iff₀ h5]
      nlinarith [sq_nonneg ((c - a) - (b - c))]
    nlinarith
  have h5 : 0 < b - a := by linarith
  have h6 : 4 * |u c| < (b - a) * ((∫ x in a..b, |q x|) * |u c|) :=
    h4.trans_lt (mul_lt_mul_of_pos_left ((h1.trans h2).trans_lt h3) h5)
  rw [← mul_assoc] at h6
  exact lt_of_mul_lt_mul_right h6 hM.le

#print axioms problem1
