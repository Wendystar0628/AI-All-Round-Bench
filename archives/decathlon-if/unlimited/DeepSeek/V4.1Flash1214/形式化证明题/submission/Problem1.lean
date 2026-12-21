import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.ContDiff.Operations
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.MeasureTheory.Integral.IntervalIntegral.IntegrationByParts
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.Topology.Order.Compact
import Mathlib.Topology.Order.DenselyOrdered

open Set MeasureTheory
open scoped Topology

-- A complex root of a digit polynomial cannot be within distance 1 of 10.
private lemma ode_extends_endpoints (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0) :
    ∀ x ∈ Set.Icc a b, deriv (deriv u) x + q x * u x = 0 := by
  let F : ℝ → ℝ := fun x => deriv (deriv u) x + q x * u x
  have hdu : Continuous (deriv u) := hu.continuous_deriv (by norm_num)
  have hd1 : ContDiff ℝ 1 (deriv u) := by
    have h := hu.deriv' (n := 1)
    simpa using h
  have hdu2 : Continuous (deriv (deriv u)) :=
    hd1.continuous_deriv (by norm_num)
  have hcontF : ContinuousOn F (Set.Icc a b) := by
    refine (hdu2.continuousOn).add ?_
    exact hq.mul hu.continuous.continuousOn
  have hzeroIoo : Set.EqOn F (fun _ : ℝ => (0 : ℝ)) (Set.Ioo a b) := by
    intro x hx
    exact hode x hx
  have hzeroIcc : Set.EqOn F (fun _ : ℝ => (0 : ℝ)) (Set.Icc a b) := by
    have hcl : closure (Set.Ioo a b) = Set.Icc a b := closure_Ioo hab.ne
    have hEqClosure :
        Set.EqOn F (fun _ : ℝ => (0 : ℝ)) (closure (Set.Ioo a b)) := by
      refine ContinuousWithinAt.eqOn_const_closure ?_ hzeroIoo
      intro x hx
      have hxIcc : x ∈ Set.Icc a b := by
        rwa [hcl] at hx
      exact (hcontF.continuousWithinAt hxIcc).mono Set.Ioo_subset_Icc_self
    simpa [hcl] using hEqClosure
  intro x hx
  exact hzeroIcc hx

open Polynomial in
theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  have hF_all := ode_extends_endpoints q u a b hab hq hu hode
  have hu_cont : Continuous u := hu.continuous
  have hneIcc : (Set.Icc a b).Nonempty := ⟨a, le_rfl, hab.le⟩
  obtain ⟨c0, hc0Icc, hc0max⟩ :=
    isCompact_Icc.exists_isMaxOn hneIcc hu_cont.abs.continuousOn
  have hMpos : 0 < |u c0| := by
    rcases hne with ⟨x, hxIoo, hxne⟩
    have hxIcc : x ∈ Set.Icc a b := Set.Ioo_subset_Icc_self hxIoo
    have hle : |u x| ≤ |u c0| := by simpa using hc0max hxIcc
    have hpos : 0 < |u x| := abs_pos.mpr hxne
    linarith
  let S : Set ℝ := Set.Icc a b ∩ {x | |u x| = |u c0|}
  have hSne : S.Nonempty := ⟨c0, hc0Icc, rfl⟩
  have hScomp : IsCompact S := by
    refine isCompact_Icc.inter_right ?_
    exact isClosed_eq hu_cont.abs continuous_const
  obtain ⟨c, hcS, hcmin⟩ :=
    hScomp.exists_isMinOn hSne continuous_id.continuousOn
  have hcIcc : c ∈ Set.Icc a b := hcS.1
  have hcM : |u c| = |u c0| := hcS.2
  have hc_leftmost : ∀ y ∈ Set.Icc a b, |u y| = |u c| → c ≤ y := by
    intro y hy hyM
    have hmem : y ∈ S := by
      refine ⟨hy, ?_⟩
      change |u y| = |u c0|
      rw [hyM, hcM]
    have h := hcmin hmem
    simpa using h
  have hc_max : ∀ y ∈ Set.Icc a b, |u y| ≤ |u c| := by
    intro y hy
    have h : |u y| ≤ |u c0| := by simpa using hc0max hy
    rw [← hcM] at h
    exact h
  have hc_ne_a : c ≠ a := by
    intro hca
    have : |u c| = 0 := by rw [hca, ha, abs_zero]
    linarith
  have hc_ne_b : c ≠ b := by
    intro hcb
    have : |u c| = 0 := by rw [hcb, hb, abs_zero]
    linarith
  have hcIoo : c ∈ Set.Ioo a b := by
    refine ⟨?_, ?_⟩
    · exact lt_of_le_of_ne hcIcc.1 (Ne.symm hc_ne_a)
    · exact lt_of_le_of_ne hcIcc.2 hc_ne_b
  have huc_ne : u c ≠ 0 := by
    intro h
    have : |u c| = 0 := by simp [h]
    linarith
  let v : ℝ → ℝ := if 0 < u c then u else fun x => -u x
  have hv_case : (0 < u c ∧ v = u) ∨ (u c < 0 ∧ v = fun x => -u x) := by
    by_cases h : 0 < u c
    · left
      refine ⟨h, ?_⟩
      simp [v, h]
    · right
      have hneg : u c < 0 := by
        have hle : u c ≤ 0 := le_of_not_gt h
        exact lt_of_le_of_ne hle huc_ne
      refine ⟨hneg, ?_⟩
      simp [v, h]
  have hv_c : v c = |u c| := by
    rcases hv_case with ⟨hpos, hv⟩ | ⟨hneg, hv⟩
    · rw [hv]
      exact (abs_of_pos hpos).symm
    · rw [hv]
      simp [abs_of_neg hneg]
  have hvc_pos : 0 < v c := by rw [hv_c]; linarith
  have hv_abs : ∀ x : ℝ, |v x| = |u x| := by
    intro x
    rcases hv_case with ⟨hpos, hv⟩ | ⟨hneg, hv⟩
    · rw [hv]
    · rw [hv]
      simp
  have hv_a : v a = 0 := by
    rcases hv_case with ⟨hpos, hv⟩ | ⟨hneg, hv⟩
    · rw [hv]; exact ha
    · rw [hv]; simp [ha]
  have hv_b : v b = 0 := by
    rcases hv_case with ⟨hpos, hv⟩ | ⟨hneg, hv⟩
    · rw [hv]; exact hb
    · rw [hv]; simp [hb]
  have hv_C2 : ContDiff ℝ 2 v := by
    rcases hv_case with ⟨hpos, hv⟩ | ⟨hneg, hv⟩
    · rwa [hv]
    · rw [hv]
      simpa using ContDiff.neg hu
  have hv_ode : ∀ x ∈ Set.Icc a b, deriv (deriv v) x + q x * v x = 0 := by
    intro x hx
    rcases hv_case with ⟨hpos, hv⟩ | ⟨hneg, hv⟩
    · rw [hv]
      exact hF_all x hx
    · rw [hv]
      have hneg1 : deriv (fun y : ℝ => -u y) = fun y => -deriv u y := by
        funext y
        simp
      have hneg2 : deriv (deriv (fun y : ℝ => -u y)) =
          fun y => -deriv (deriv u) y := by
        rw [hneg1]
        funext y
        simp
      rw [hneg2]
      have h := hF_all x hx
      linarith
  have hv_le : ∀ x ∈ Set.Icc a b, |v x| ≤ |v c| := by
    intro x hx
    simpa [hv_abs, hv_c] using hc_max x hx
  have hv_lt_before : ∀ x ∈ Set.Icc a b, x < c → |v x| < |v c| := by
    intro x hx hxc
    have hle := hv_le x hx
    by_contra hnot
    have heq : |v x| = |v c| := le_antisymm hle (le_of_not_gt hnot)
    have hequ : |u x| = |u c| := by
      simpa [hv_abs, hv_c] using heq
    have hcx : c ≤ x := hc_leftmost x hx hequ
    linarith
  have hlocal : IsLocalMax v c := by
    have hev : ∀ᶠ x in 𝓝 c, v x ≤ v c := by
      filter_upwards [isOpen_Ioo.mem_nhds hcIoo] with x hx
      have hxIcc : x ∈ Set.Icc a b := Set.Ioo_subset_Icc_self hx
      have h1 : v x ≤ |v x| := le_abs_self _
      have h2 : |v x| ≤ |v c| := hv_le x hxIcc
      have h3 : |v c| = v c := abs_of_pos hvc_pos
      linarith
    exact hev
  have hvc_deriv : deriv v c = 0 := hlocal.deriv_eq_zero
  have hv_deriv_cont : Continuous (deriv v) := hv_C2.continuous_deriv (by norm_num)
  have hv2_cont : Continuous (deriv (deriv v)) := by
    have hd1 : ContDiff ℝ 1 (deriv v) := by
      have h := hv_C2.deriv' (n := 1)
      simpa using h
    exact hd1.continuous_deriv (by norm_num)
  have hv_diff_deriv : Differentiable ℝ (deriv v) := hv_C2.differentiable_deriv_two
  -- Integration by parts on [a,c].
  have hibp1 := intervalIntegral.integral_mul_deriv_eq_deriv_mul
    (a := a) (b := c)
    (u := fun x : ℝ => x - a) (u' := fun _ : ℝ => (1 : ℝ))
    (v := deriv v) (v' := fun x : ℝ => deriv (deriv v) x)
    (fun x hx => by
      have h := (hasDerivAt_id x).sub_const a
      simpa using h)
    (fun x hx => (hv_diff_deriv x).hasDerivAt)
    (by exact (continuous_const.intervalIntegrable a c))
    (hv2_cont.intervalIntegrable a c)
  have hftc1 : (∫ x in a..c, deriv v x) = v c - v a := by
    exact intervalIntegral.integral_deriv_eq_sub
      (f := v)
      (fun x hx => hv_C2.differentiable (by norm_num) x)
      (hv_deriv_cont.intervalIntegrable a c)
  have hI1 : (∫ x in a..c, (x - a) * deriv (deriv v) x) = -v c := by
    rw [hvc_deriv] at hibp1
    simp at hibp1
    rw [hftc1, hv_a] at hibp1
    linarith
  have hcongr1 :
      (∫ x in a..c, (x - a) * deriv (deriv v) x) =
        - (∫ x in a..c, (x - a) * q x * v x) := by
    rw [← intervalIntegral.integral_neg]
    apply intervalIntegral.integral_congr_Ioo_of_le (μ := volume) hcIoo.1.le
    intro x hx
    change (x - a) * deriv (deriv v) x = -((x - a) * q x * v x)
    have hxIcc : x ∈ Set.Icc a b := by
      refine ⟨?_, ?_⟩
      · exact (Set.mem_Ioo.mp hx).1.le
      · exact ((Set.mem_Ioo.mp hx).2).le.trans hcIoo.2.le
    have h := hv_ode x hxIcc
    have h' : deriv (deriv v) x = -(q x * v x) := by linarith
    rw [h']
    ring
  have hM1 : v c = ∫ x in a..c, (x - a) * q x * v x := by
    linarith
  -- Integration by parts on [c,b].
  have hibp2 := intervalIntegral.integral_mul_deriv_eq_deriv_mul
    (a := c) (b := b)
    (u := fun x : ℝ => b - x) (u' := fun _ : ℝ => (-1 : ℝ))
    (v := deriv v) (v' := fun x : ℝ => deriv (deriv v) x)
    (fun x hx => by
      have h := (hasDerivAt_id x).const_sub b
      simpa using h)
    (fun x hx => (hv_diff_deriv x).hasDerivAt)
    (by exact (continuous_const.intervalIntegrable c b))
    (hv2_cont.intervalIntegrable c b)
  have hftc2 : (∫ x in c..b, deriv v x) = v b - v c := by
    exact intervalIntegral.integral_deriv_eq_sub
      (f := v)
      (fun x hx => hv_C2.differentiable (by norm_num) x)
      (hv_deriv_cont.intervalIntegrable c b)
  have hI2 : (∫ x in c..b, (b - x) * deriv (deriv v) x) = -v c := by
    rw [hvc_deriv] at hibp2
    simp at hibp2
    rw [hftc2, hv_b] at hibp2
    linarith
  have hcongr2 :
      (∫ x in c..b, (b - x) * deriv (deriv v) x) =
        - (∫ x in c..b, (b - x) * q x * v x) := by
    rw [← intervalIntegral.integral_neg]
    apply intervalIntegral.integral_congr_Ioo_of_le (μ := volume) hcIoo.2.le
    intro x hx
    change (b - x) * deriv (deriv v) x = -((b - x) * q x * v x)
    have hxIcc : x ∈ Set.Icc a b := by
      refine ⟨?_, ?_⟩
      · exact hcIoo.1.le.trans (Set.mem_Ioo.mp hx).1.le
      · exact (Set.mem_Ioo.mp hx).2.le
    have h := hv_ode x hxIcc
    have h' : deriv (deriv v) x = -(q x * v x) := by linarith
    rw [h']
    ring
  have hM2 : v c = ∫ x in c..b, (b - x) * q x * v x := by
    linarith
  -- There is a point in (a,c) where q is nonzero.
  have hq_nonzero : ∃ x ∈ Set.Ioo a c, q x ≠ 0 := by
    by_contra hqzero_not
    push Not at hqzero_not
    have hq_cont_ac : ContinuousOn q (Set.Icc a c) := by
      refine hq.mono ?_
      intro x hx
      exact ⟨hx.1, hx.2.trans hcIoo.2.le⟩
    have hcl : closure (Set.Ioo a c) = Set.Icc a c := closure_Ioo (ne_of_lt hcIoo.1)
    have hEqClosure : Set.EqOn q (fun _ : ℝ => (0 : ℝ)) (closure (Set.Ioo a c)) := by
      refine ContinuousWithinAt.eqOn_const_closure ?_ ?_
      · intro x hx
        have hxIcc : x ∈ Set.Icc a c := by rwa [hcl] at hx
        exact (hq_cont_ac.continuousWithinAt hxIcc).mono Set.Ioo_subset_Icc_self
      · intro x hx
        exact hqzero_not x hx
    have hq_zero_ac : Set.EqOn q (fun _ : ℝ => (0 : ℝ)) (Set.Icc a c) := by
      simpa [hcl] using hEqClosure
    have hint_zero : (∫ x in a..c, (x - a) * q x * v x) = 0 := by
      have hcongr := intervalIntegral.integral_congr_Ioo_of_le (μ := volume) hcIoo.1.le
        (f := fun x : ℝ => (x - a) * q x * v x) (g := fun _ : ℝ => (0 : ℝ))
        (by
          intro x hx
          have hxIcc : x ∈ Set.Icc a c := ⟨hx.1.le, hx.2.le⟩
          change (x - a) * q x * v x = 0
          rw [hq_zero_ac hxIcc]
          ring)
      simpa using hcongr
    linarith
  have hxma_cont : Continuous (fun x : ℝ => x - a) := continuous_id.sub continuous_const
  have hqb_cont : Continuous (fun x : ℝ => b - x) := continuous_const.sub continuous_id
  have hq_abs_cont_ac : ContinuousOn (fun x : ℝ => |q x|) (Set.Icc a c) := by
    refine (hq.mono ?_).abs
    intro x hx
    exact ⟨hx.1, hx.2.trans hcIoo.2.le⟩
  have hq_abs_cont_cb : ContinuousOn (fun x : ℝ => |q x|) (Set.Icc c b) := by
    refine (hq.mono ?_).abs
    intro x hx
    exact ⟨hcIoo.1.le.trans hx.1, hx.2⟩
  have hv_cont : Continuous v := hv_C2.continuous
  let w1 : ℝ → ℝ := fun x => (x - a) * |q x|
  let W1 : ℝ := ∫ x in a..c, w1 x
  have hw1_cont : ContinuousOn w1 (Set.Icc a c) := by
    exact hxma_cont.continuousOn.mul hq_abs_cont_ac
  have hint_w1 : IntervalIntegrable w1 volume a c :=
    hw1_cont.intervalIntegrable_of_Icc hcIoo.1.le
  have hint_abs1 : IntervalIntegrable (fun x : ℝ => |(x - a) * q x * v x|) volume a c := by
    have hc : ContinuousOn (fun x : ℝ => |(x - a) * q x * v x|) (Set.Icc a c) := by
      have h1 : ContinuousOn (fun x : ℝ => x - a) (Set.Icc a c) := hxma_cont.continuousOn
      have h2 : ContinuousOn (fun x : ℝ => q x * v x) (Set.Icc a c) := by
        refine (hq.mono ?_).mul hv_cont.continuousOn
        intro x hx
        exact ⟨hx.1, hx.2.trans hcIoo.2.le⟩
      simpa [Pi.mul_apply, mul_assoc] using (h1.mul h2).abs
    exact hc.intervalIntegrable_of_Icc hcIoo.1.le
  have hM_abs1 : v c ≤ ∫ x in a..c, |(x - a) * q x * v x| := by
    have h := intervalIntegral.abs_integral_le_integral_abs
      (μ := volume) (a := a) (b := c)
      (f := fun x : ℝ => (x - a) * q x * v x) hcIoo.1.le
    rw [← hM1, abs_of_pos hvc_pos] at h
    exact h
  have hcongr_abs1 :
      (∫ x in a..c, |(x - a) * q x * v x|) =
        ∫ x in a..c, w1 x * |v x| := by
    apply intervalIntegral.integral_congr_Ioo_of_le (μ := volume) hcIoo.1.le
    intro x hx
    have hxge : 0 ≤ x - a := by linarith [hx.1]
    have hxma_abs : |x - a| = x - a := abs_of_nonneg hxge
    dsimp [w1]
    rw [abs_mul, abs_mul, hxma_abs]
  have hbound1_abs :
      (∫ x in a..c, w1 x * |v x|) ≤ v c * W1 := by
    have hg_cont : ContinuousOn (fun x : ℝ => v c * w1 x) (Set.Icc a c) :=
      continuousOn_const.mul hw1_cont
    have hint_g : IntervalIntegrable (fun x : ℝ => v c * w1 x) volume a c :=
      hg_cont.intervalIntegrable_of_Icc hcIoo.1.le
    have hf_cont : ContinuousOn (fun x : ℝ => w1 x * |v x|) (Set.Icc a c) :=
      hw1_cont.mul hv_cont.abs.continuousOn
    have hint_f : IntervalIntegrable (fun x : ℝ => w1 x * |v x|) volume a c :=
      hf_cont.intervalIntegrable_of_Icc hcIoo.1.le
    have hmono := intervalIntegral.integral_mono_on hcIoo.1.le hint_f hint_g
      (by
        intro x hx
        have hxIcc : x ∈ Set.Icc a b := ⟨hx.1, hx.2.trans hcIoo.2.le⟩
        have hvx : |v x| ≤ v c := by
          have h := hv_le x hxIcc
          have hvc_abs : |v c| = v c := abs_of_pos hvc_pos
          linarith
        have hxma_nonneg : 0 ≤ x - a := by linarith [hx.1]
        have hq_abs_nonneg : 0 ≤ |q x| := abs_nonneg _
        dsimp [w1]
        nlinarith [mul_nonneg hxma_nonneg hq_abs_nonneg])
    have hint_const : (∫ x in a..c, v c * w1 x) = v c * W1 := by
      exact intervalIntegral.integral_const_mul (v c) w1
    rw [hint_const] at hmono
    exact hmono
  have hM_lt :
      v c < v c * W1 := by
    have hf_cont : ContinuousOn (fun x : ℝ => |(x - a) * q x * v x|) (Set.Icc a c) := by
      have h1 : ContinuousOn (fun x : ℝ => x - a) (Set.Icc a c) := hxma_cont.continuousOn
      have h2 : ContinuousOn (fun x : ℝ => q x * v x) (Set.Icc a c) := by
        refine (hq.mono ?_).mul hv_cont.continuousOn
        intro x hx
        exact ⟨hx.1, hx.2.trans hcIoo.2.le⟩
      simpa [Pi.mul_apply, mul_assoc] using (h1.mul h2).abs
    have hg_cont : ContinuousOn (fun x : ℝ => v c * w1 x) (Set.Icc a c) :=
      continuousOn_const.mul hw1_cont
    have hlt := intervalIntegral.integral_lt_integral_of_continuousOn_of_le_of_exists_lt
      (f := fun x : ℝ => |(x - a) * q x * v x|)
      (g := fun x : ℝ => v c * w1 x)
      hcIoo.1 hf_cont hg_cont
      (by
        intro x hx
        have hxIcc_ac : x ∈ Set.Icc a c := ⟨hx.1.le, hx.2⟩
        have hxIcc : x ∈ Set.Icc a b := ⟨hxIcc_ac.1, hxIcc_ac.2.trans hcIoo.2.le⟩
        have hvx : |v x| ≤ v c := by
          have h := hv_le x hxIcc
          have hvc_abs : |v c| = v c := abs_of_pos hvc_pos
          linarith
        have hxma_nonneg : 0 ≤ x - a := by linarith [hx.1]
        have hq_abs_nonneg : 0 ≤ |q x| := abs_nonneg _
        dsimp [w1]
        rw [abs_mul, abs_mul]
        have hxma_abs : |x - a| = x - a := abs_of_nonneg hxma_nonneg
        rw [hxma_abs]
        nlinarith [mul_nonneg hxma_nonneg hq_abs_nonneg])
      (by
        rcases hq_nonzero with ⟨x0, hx0Ioo, hx0q⟩
        refine ⟨x0, ⟨hx0Ioo.1.le, hx0Ioo.2.le⟩, ?_⟩
        have hx0Icc : x0 ∈ Set.Icc a b :=
          ⟨hx0Ioo.1.le, hx0Ioo.2.le.trans hcIoo.2.le⟩
        have hvx0 : |v x0| < v c := by
          have h := hv_lt_before x0 hx0Icc hx0Ioo.2
          have hvc_abs : |v c| = v c := abs_of_pos hvc_pos
          linarith
        have hx0ma : 0 < x0 - a := by linarith [hx0Ioo.1]
        have hqpos : 0 < |q x0| := abs_pos.mpr hx0q
        dsimp [w1]
        rw [abs_mul, abs_mul]
        have hx0ma_abs : |x0 - a| = x0 - a := abs_of_nonneg hx0ma.le
        rw [hx0ma_abs]
        have hprodpos : 0 < (x0 - a) * |q x0| := mul_pos hx0ma hqpos
        nlinarith [mul_lt_mul_of_pos_left hvx0 hprodpos])
    have hconst : (∫ x in a..c, v c * w1 x) = v c * W1 :=
      intervalIntegral.integral_const_mul (v c) w1
    have hconv : (∫ x in a..c, |(x - a) * q x * v x|) =
        ∫ x in a..c, w1 x * |v x| := hcongr_abs1
    have hM_abs1' : v c ≤ ∫ x in a..c, w1 x * |v x| := by
      rwa [hconv] at hM_abs1
    rw [hconst] at hlt
    linarith
  have hW1_gt_one : 1 < W1 := by
    nlinarith [hM_lt, hvc_pos]
  let A1 : ℝ := ∫ x in a..c, |q x|
  have hW1_le : W1 ≤ (c - a) * A1 := by
    have hg_cont : ContinuousOn (fun x : ℝ => (c - a) * |q x|) (Set.Icc a c) :=
      continuousOn_const.mul hq_abs_cont_ac
    have hint_g : IntervalIntegrable (fun x : ℝ => (c - a) * |q x|)
        volume a c := hg_cont.intervalIntegrable_of_Icc hcIoo.1.le
    have hmono := intervalIntegral.integral_mono_on hcIoo.1.le hint_w1 hint_g
      (by
        intro x hx
        have hxge : 0 ≤ x - a := by linarith [hx.1]
        have hxle : x - a ≤ c - a := by linarith [hx.2]
        have hq_abs_nonneg : 0 ≤ |q x| := abs_nonneg _
        dsimp [w1]
        exact mul_le_mul_of_nonneg_right hxle hq_abs_nonneg)
    have hconst : (∫ x in a..c, (c - a) * |q x|) = (c - a) * A1 :=
      intervalIntegral.integral_const_mul (c - a) (fun x : ℝ => |q x|)
    rw [hconst] at hmono
    exact hmono
  have hcma_pos : 0 < c - a := by linarith [hcIoo.1]
  have hA1_lower : (1 : ℝ) / (c - a) < A1 := by
    have h1 : 1 < (c - a) * A1 := lt_of_lt_of_le hW1_gt_one hW1_le
    rw [div_lt_iff₀ hcma_pos]
    have hcomm : A1 * (c - a) = (c - a) * A1 := by ring
    linarith
  let w2 : ℝ → ℝ := fun x => (b - x) * |q x|
  let W2 : ℝ := ∫ x in c..b, w2 x
  have hw2_cont : ContinuousOn w2 (Set.Icc c b) := by
    exact hqb_cont.continuousOn.mul hq_abs_cont_cb
  have hint_w2 : IntervalIntegrable w2 volume c b :=
    hw2_cont.intervalIntegrable_of_Icc hcIoo.2.le
  have hM_abs2 : v c ≤ ∫ x in c..b, |(b - x) * q x * v x| := by
    have h := intervalIntegral.abs_integral_le_integral_abs
      (μ := volume) (a := c) (b := b)
      (f := fun x : ℝ => (b - x) * q x * v x) hcIoo.2.le
    rw [← hM2, abs_of_pos hvc_pos] at h
    exact h
  have hcongr_abs2 :
      (∫ x in c..b, |(b - x) * q x * v x|) =
        ∫ x in c..b, w2 x * |v x| := by
    apply intervalIntegral.integral_congr_Ioo_of_le (μ := volume) hcIoo.2.le
    intro x hx
    have hxge : 0 ≤ b - x := by linarith [hx.2]
    have hxb_abs : |b - x| = b - x := abs_of_nonneg hxge
    dsimp [w2]
    rw [abs_mul, abs_mul, hxb_abs]
  have hbound2_abs :
      (∫ x in c..b, w2 x * |v x|) ≤ v c * W2 := by
    have hg_cont : ContinuousOn (fun x : ℝ => v c * w2 x) (Set.Icc c b) :=
      continuousOn_const.mul hw2_cont
    have hint_g : IntervalIntegrable (fun x : ℝ => v c * w2 x) volume c b :=
      hg_cont.intervalIntegrable_of_Icc hcIoo.2.le
    have hf_cont : ContinuousOn (fun x : ℝ => w2 x * |v x|) (Set.Icc c b) :=
      hw2_cont.mul hv_cont.abs.continuousOn
    have hint_f : IntervalIntegrable (fun x : ℝ => w2 x * |v x|) volume c b :=
      hf_cont.intervalIntegrable_of_Icc hcIoo.2.le
    have hmono := intervalIntegral.integral_mono_on hcIoo.2.le hint_f hint_g
      (by
        intro x hx
        have hxIcc : x ∈ Set.Icc a b := ⟨hcIoo.1.le.trans hx.1, hx.2⟩
        have hvx : |v x| ≤ v c := by
          have h := hv_le x hxIcc
          have hvc_abs : |v c| = v c := abs_of_pos hvc_pos
          linarith
        have hxb_nonneg : 0 ≤ b - x := by linarith [hx.2]
        have hq_abs_nonneg : 0 ≤ |q x| := abs_nonneg _
        dsimp [w2]
        have hA_nonneg : 0 ≤ (b - x) * |q x| := mul_nonneg hxb_nonneg hq_abs_nonneg
        calc
          (b - x) * |q x| * |v x| ≤ (b - x) * |q x| * v c :=
            mul_le_mul_of_nonneg_left hvx hA_nonneg
          _ = v c * ((b - x) * |q x|) := by ring)
    have hconst : (∫ x in c..b, v c * w2 x) = v c * W2 :=
      intervalIntegral.integral_const_mul (v c) w2
    rw [hconst] at hmono
    exact hmono
  have hvc_le_times : v c ≤ v c * W2 := by
    have hsum : v c ≤ ∫ x in c..b, w2 x * |v x| := by
      have := hM_abs2
      rwa [hcongr_abs2] at this
    linarith
  have hW2_ge_one : 1 ≤ W2 := by
    have h1 : v c / v c ≤ W2 := by
      rw [div_le_iff₀ hvc_pos]
      linarith [hvc_le_times]
    have h2 : v c / v c = 1 := div_self (ne_of_gt hvc_pos)
    simpa [h2] using h1
  let A2 : ℝ := ∫ x in c..b, |q x|
  have hW2_le : W2 ≤ (b - c) * A2 := by
    have hg_cont : ContinuousOn (fun x : ℝ => (b - c) * |q x|) (Set.Icc c b) :=
      continuousOn_const.mul hq_abs_cont_cb
    have hint_g : IntervalIntegrable (fun x : ℝ => (b - c) * |q x|)
        volume c b := hg_cont.intervalIntegrable_of_Icc hcIoo.2.le
    have hmono := intervalIntegral.integral_mono_on hcIoo.2.le hint_w2 hint_g
      (by
        intro x hx
        have hxb_nonneg : 0 ≤ b - x := by linarith [hx.2]
        have hxle : b - x ≤ b - c := by linarith [hx.1]
        have hq_abs_nonneg : 0 ≤ |q x| := abs_nonneg _
        dsimp [w2]
        exact mul_le_mul_of_nonneg_right hxle hq_abs_nonneg)
    have hconst : (∫ x in c..b, (b - c) * |q x|) = (b - c) * A2 :=
      intervalIntegral.integral_const_mul (b - c) (fun x : ℝ => |q x|)
    rw [hconst] at hmono
    exact hmono
  have hbc_pos : 0 < b - c := by linarith [hcIoo.2]
  have hA2_lower : (1 : ℝ) / (b - c) ≤ A2 := by
    have h1 : 1 ≤ (b - c) * A2 := le_trans hW2_ge_one hW2_le
    rw [div_le_iff₀ hbc_pos]
    have hcomm : A2 * (b - c) = (b - c) * A2 := by ring
    linarith
  have hA1_int : IntervalIntegrable (fun x : ℝ => |q x|) volume a c :=
    hq_abs_cont_ac.intervalIntegrable_of_Icc hcIoo.1.le
  have hA2_int : IntervalIntegrable (fun x : ℝ => |q x|) volume c b :=
    hq_abs_cont_cb.intervalIntegrable_of_Icc hcIoo.2.le
  have hsplit_int :
      (∫ x in a..b, |q x|) = A1 + A2 := by
    have h := intervalIntegral.integral_add_adjacent_intervals hA1_int hA2_int
    exact h.symm
  have hsum_lower :
      (1 : ℝ) / (c - a) + 1 / (b - c) < A1 + A2 := by
    linarith [hA1_lower, hA2_lower]
  have hAMHM :
      (4 : ℝ) / (b - a) ≤ (1 : ℝ) / (c - a) + 1 / (b - c) := by
    have hbma_ne : b - a ≠ 0 := by linarith [hab]
    have hcma_ne : c - a ≠ 0 := ne_of_gt hcma_pos
    have hbc_ne : b - c ≠ 0 := ne_of_gt hbc_pos
    have hdiff :
        (1 : ℝ) / (c - a) + 1 / (b - c) - 4 / (b - a) =
          ((c - a) - (b - c)) ^ 2 /
            ((c - a) * (b - c) * (b - a)) := by
      field_simp [hcma_ne, hbc_ne, hbma_ne]
      ring
    have hden : 0 < (c - a) * (b - c) * (b - a) := by positivity
    have hnonneg : 0 ≤ ((c - a) - (b - c)) ^ 2 /
        ((c - a) * (b - c) * (b - a)) :=
      div_nonneg (sq_nonneg _) hden.le
    linarith [hdiff, hnonneg]
  have hfinal_lower : 4 < (b - a) * (A1 + A2) := by
    have hbapos : 0 < b - a := by linarith [hab]
    have hlt : 4 / (b - a) < A1 + A2 :=
      lt_of_le_of_lt hAMHM hsum_lower
    have h := (div_lt_iff₀ hbapos).mp hlt
    have hcomm : (b - a) * (A1 + A2) = (A1 + A2) * (b - a) := by ring
    linarith
  rw [hsplit_int]
  exact hfinal_lower
