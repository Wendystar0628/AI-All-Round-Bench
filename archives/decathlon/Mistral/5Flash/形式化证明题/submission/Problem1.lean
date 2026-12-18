import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.ContDiff.Operations
import Mathlib.Analysis.Calculus.MeanValue
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.Topology.Order.IntermediateValue
import Mathlib.Topology.Order.Compact

open Set Filter MeasureTheory
open scoped intervalIntegral Topology
open intervalIntegral

noncomputable section

set_option maxHeartbeats 600000

/-! ## Helper lemmas -/

/-- A continuous nonnegative function on `[a,b]` (`a < b`) that is positive at some point
has positive interval integral. -/
lemma integral_pos_of_continuousOn_nonneg_of_pos {f : ℝ → ℝ} {a b x₀ : ℝ} (hab : a < b)
    (hf : ContinuousOn f (Icc a b)) (hnneg : ∀ x ∈ Icc a b, 0 ≤ f x)
    (hx₀ : x₀ ∈ Icc a b) (hpos : 0 < f x₀) : 0 < ∫ x in a..b, f x := by
  set c := fun x : ℝ => max a (min b x) with hc_def
  have hc_cont : Continuous c := continuous_const.max (continuous_const.min continuous_id)
  have hc_maps : ∀ x, c x ∈ Icc a b := fun x =>
    ⟨le_max_left _ _, max_le hab.le (min_le_left _ _)⟩
  set F := f ∘ c with hF_def
  have hF_cont : Continuous F := hf.comp_continuous hc_cont hc_maps
  have hc_of_mem : ∀ x ∈ Icc a b, c x = x := by
    intro x hx
    rw [hc_def]
    simp [min_eq_right hx.2, max_eq_right hx.1]
  have hF_pos : 0 < F x₀ := by
    rw [hF_def, Function.comp_apply, hc_of_mem x₀ hx₀]
    exact hpos
  obtain ⟨ε, hε, hball⟩ : ∃ ε > 0, Metric.ball x₀ ε ⊆ {x | 0 < F x} := by
    have hnhds : F ⁻¹' (Ioi 0) ∈ 𝓝 x₀ :=
      hF_cont.continuousAt (isOpen_Ioi.mem_nhds hF_pos)
    rcases Metric.mem_nhds_iff.mp hnhds with ⟨ε, hε, hball⟩
    exact ⟨ε, hε, hball⟩
  set lo := max a (x₀ - ε / 2) with hlo_def
  set hi := min b (x₀ + ε / 2) with hhi_def
  have hlo_a : a ≤ lo := by rw [hlo_def]; exact le_max_left _ _
  have hhi_b : hi ≤ b := by rw [hhi_def]; exact min_le_left _ _
  have hlohi : lo < hi := by
    rw [hlo_def, hhi_def, max_lt_iff]
    constructor
    · rw [lt_min_iff]
      exact ⟨hab, by linarith [hx₀.1]⟩
    · rw [lt_min_iff]
      exact ⟨by linarith [hx₀.2], by linarith⟩
  have hsub : Icc lo hi ⊆ Icc a b := Icc_subset_Icc hlo_a hhi_b
  have hpos_on : ∀ x ∈ Ioo lo hi, 0 < f x := by
    intro x hx
    rcases hx with ⟨hxlo, hxhi⟩
    have hlo' : x₀ - ε / 2 ≤ lo := by rw [hlo_def]; exact le_max_right _ _
    have hhi' : hi ≤ x₀ + ε / 2 := by rw [hhi_def]; exact min_le_right _ _
    have hx_ball : x ∈ Metric.ball x₀ ε := by
      rw [Metric.mem_ball, Real.dist_eq, abs_lt]
      have h1 : x₀ - ε < x := by linarith
      have h2 : x < x₀ + ε := by linarith
      exact ⟨by linarith, by linarith⟩
    have hFx : 0 < F x := hball hx_ball
    have hxmem : x ∈ Icc a b := hsub (Ioo_subset_Icc_self ⟨hxlo, hxhi⟩)
    rw [hF_def, Function.comp_apply, hc_of_mem x hxmem] at hFx
    exact hFx
  have hpos_int : 0 < ∫ x in lo..hi, f x :=
    intervalIntegral_pos_of_pos_on
      ((hf.mono hsub).intervalIntegrable_of_Icc hlohi.le) hpos_on hlohi
  have hle : (∫ x in lo..hi, f x) ≤ ∫ x in a..b, f x :=
    integral_mono_interval hlo_a hlohi.le hhi_b
      ((ae_restrict_iff' measurableSet_Ioc).mpr
        (ae_of_all volume fun x hx => hnneg x (Ioc_subset_Icc_self hx)))
      (hf.intervalIntegrable_of_Icc hab.le)
  linarith

/-- If a continuous nonnegative function on `[a,b]` (`a < b`) has zero integral,
it vanishes identically on `[a,b]`. -/
lemma eq_zero_of_integral_eq_zero_of_continuousOn_nonneg {f : ℝ → ℝ} {a b : ℝ} (hab : a < b)
    (hf : ContinuousOn f (Icc a b)) (hnneg : ∀ x ∈ Icc a b, 0 ≤ f x)
    (hint : ∫ x in a..b, f x = 0) : ∀ x ∈ Icc a b, f x = 0 := by
  intro x hx
  by_contra hne
  have hpos : 0 < f x := (hnneg x hx).lt_of_ne (Ne.symm hne)
  have h := integral_pos_of_continuousOn_nonneg_of_pos hab hf hnneg hx hpos
  linarith

/-- If a continuous nonnegative function on `[a,b]` (`a < b`) has positive integral,
it is positive at some point of the open interval `(a,b)`. -/
lemma exists_pos_in_Ioo_of_integral_pos {f : ℝ → ℝ} {a b : ℝ} (hab : a < b)
    (hf : ContinuousOn f (Icc a b)) (hnneg : ∀ x ∈ Icc a b, 0 ≤ f x)
    (hint : 0 < ∫ x in a..b, f x) : ∃ x ∈ Ioo a b, 0 < f x := by
  by_contra! h
  have hzero_on_Ioo : ∀ x ∈ Ioo a b, f x = 0 :=
    fun x hx => le_antisymm (h x hx) (hnneg x (Ioo_subset_Icc_self hx))
  set c := fun x : ℝ => max a (min b x) with hc_def
  have hc_cont : Continuous c := continuous_const.max (continuous_const.min continuous_id)
  have hc_maps : ∀ x, c x ∈ Icc a b := fun x =>
    ⟨le_max_left _ _, max_le hab.le (min_le_left _ _)⟩
  set F := f ∘ c with hF_def
  have hF_cont : Continuous F := hf.comp_continuous hc_cont hc_maps
  have hc_of_mem : ∀ x ∈ Icc a b, c x = x := by
    intro x hx
    rw [hc_def]
    simp [min_eq_right hx.2, max_eq_right hx.1]
  have hF_zero_on : EqOn F (fun _ => (0 : ℝ)) (Ioo a b) := by
    intro x hx
    rw [hF_def, Function.comp_apply, hc_of_mem x (Ioo_subset_Icc_self hx)]
    exact hzero_on_Ioo x hx
  have hF_zero_closure : EqOn F (fun _ => (0 : ℝ)) (closure (Ioo a b)) :=
    Set.EqOn.closure hF_zero_on hF_cont continuous_const
  rw [closure_Ioo (ne_of_lt hab)] at hF_zero_closure
  have hf_zero : ∀ x ∈ Icc a b, f x = 0 := by
    intro x hx
    have hFx := hF_zero_closure hx
    rw [hF_def, Function.comp_apply, hc_of_mem x hx] at hFx
    exact hFx
  have hempty : Ioc b a = ∅ := Ioc_eq_empty (not_lt.mpr hab.le)
  have hint0 : ∫ x in a..b, f x = 0 := by
    calc
      ∫ x in a..b, f x = ∫ _x in a..b, (0 : ℝ) :=
        integral_congr_ae' (ae_of_all volume fun x hx => hf_zero x (Ioc_subset_Icc_self hx))
          (ae_of_all volume fun x hx => by simp [hempty] at hx)
      _ = 0 := by simp
  linarith

/-! ## Core argument -/

/-- If `v` satisfies the hypotheses of the problem and is positive at some point of `(a,b)`,
then `4 < (b - a) * ∫ x in a..b, |q x|`. -/
lemma lyapunov_core (q v : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Icc a b)) (hv : ContDiff ℝ 2 v)
    (hode : ∀ x ∈ Ioo a b, deriv (deriv v) x + q x * v x = 0)
    (ha : v a = 0) (hb : v b = 0) (hpos : ∃ x ∈ Ioo a b, 0 < v x) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  obtain ⟨x₀, hx₀, hx₀pos⟩ := hpos
  have hv_cont : Continuous v := hv.continuous
  have hv_diff : Differentiable ℝ v := hv.differentiable (by norm_num)
  have hv_deriv_cont : Continuous (deriv v) := hv.continuous_deriv (by norm_num)
  have hv_deriv_diff : Differentiable ℝ (deriv v) := hv.differentiable_deriv_two
  have hv_deriv2_cont : Continuous (deriv (deriv v)) :=
    (hv.deriv' : ContDiff ℝ 1 (deriv v)).continuous_deriv (by norm_num)
  have hq_abs_cont : ContinuousOn (fun x => |q x|) (Icc a b) :=
    continuous_abs.comp_continuousOn hq
  have hode' : ∀ x ∈ Ioo a b, deriv (deriv v) x = -(q x * v x) := by
    intro x hx
    have h := hode x hx
    linarith
  -- the zero set of `v` inside `[a,b]`
  set Z := {x | v x = 0} ∩ Icc a b with hZ_def
  have hZ_closed : IsClosed Z :=
    (isClosed_eq hv_cont continuous_const).inter isClosed_Icc
  have haZ : a ∈ Z := ⟨ha, left_mem_Icc.mpr hab.le⟩
  have hbZ : b ∈ Z := ⟨hb, right_mem_Icc.mpr hab.le⟩
  -- α = largest zero of `v` in `[a, x₀]`
  set S := Z ∩ Icc a x₀ with hS_def
  have hS_closed : IsClosed S := hZ_closed.inter isClosed_Icc
  have hSne : S.Nonempty := ⟨a, haZ, ⟨le_refl _, hx₀.1.le⟩⟩
  have hSbdd : BddAbove S := ⟨x₀, fun _ hy => hy.2.2⟩
  set α := sSup S with hα_def
  have hαmem : α ∈ S := hS_closed.csSup_mem hSne hSbdd
  have hαv : v α = 0 := hαmem.1.1
  have hαmem_Icc : α ∈ Icc a x₀ := hαmem.2
  have ha_α : a ≤ α := hαmem_Icc.1
  have hα_x₀ : α ≤ x₀ := hαmem_Icc.2
  -- β = smallest zero of `v` in `[x₀, b]`
  set T := Z ∩ Icc x₀ b with hT_def
  have hT_closed : IsClosed T := hZ_closed.inter isClosed_Icc
  have hTne : T.Nonempty := ⟨b, hbZ, ⟨hx₀.2.le, le_refl _⟩⟩
  have hTbdd : BddBelow T := ⟨x₀, fun _ hy => hy.2.1⟩
  set β := sInf T with hβ_def
  have hβmem : β ∈ T := hT_closed.csInf_mem hTne hTbdd
  have hβv : v β = 0 := hβmem.1.1
  have hβmem_Icc : β ∈ Icc x₀ b := hβmem.2
  have hx₀_β : x₀ ≤ β := hβmem_Icc.1
  have hβ_b : β ≤ b := hβmem_Icc.2
  have hα_lt_x₀ : α < x₀ := by
    by_contra! h
    have hEq : α = x₀ := le_antisymm hα_x₀ h
    rw [hEq] at hαv
    linarith
  have hx₀_lt_β : x₀ < β := by
    by_contra! h
    have hEq : β = x₀ := le_antisymm h hx₀_β
    rw [hEq] at hβv
    linarith
  have hα_lt_β : α < β := lt_trans hα_lt_x₀ hx₀_lt_β
  -- `v` is positive on `(α, β)`
  have hpos_on : ∀ x ∈ Ioo α β, 0 < v x := by
    intro x hx
    rcases hx with ⟨hαx, hxβ⟩
    by_cases hxle : x ≤ x₀
    · by_contra! hnp
      by_cases hz : v x = 0
      · have hxS : x ∈ S := by
          rw [hS_def]
          exact ⟨⟨hz, ⟨by linarith, by linarith [hx₀.2]⟩⟩, ⟨by linarith, hxle⟩⟩
        have hxleα : x ≤ α := le_csSup hSbdd hxS
        linarith
      · have hneg : v x < 0 := lt_of_le_of_ne hnp hz
        have h0mem : (0 : ℝ) ∈ Icc (v x) (v x₀) := ⟨hneg.le, hx₀pos.le⟩
        obtain ⟨y, hy, hy0⟩ := intermediate_value_Icc hxle hv_cont.continuousOn h0mem
        have hyx : x < y := by
          by_contra! hle'
          have hEq : y = x := le_antisymm hle' hy.1
          rw [hEq] at hy0
          exact hz hy0
        have hyS : y ∈ S := by
          rw [hS_def]
          exact ⟨⟨hy0, ⟨by linarith, by linarith [hy.2, hx₀.2]⟩⟩, ⟨by linarith, hy.2⟩⟩
        have hyleα : y ≤ α := le_csSup hSbdd hyS
        linarith
    · have hxge : x₀ ≤ x := le_of_lt (lt_of_not_ge hxle)
      by_contra! hnp
      by_cases hz : v x = 0
      · have hxT : x ∈ T := by
          rw [hT_def]
          exact ⟨⟨hz, ⟨by linarith, by linarith [ha_α, hαx]⟩⟩, ⟨hxge, by linarith⟩⟩
        have hβlex : β ≤ x := csInf_le hTbdd hxT
        linarith
      · have hneg : v x < 0 := lt_of_le_of_ne hnp hz
        have h0mem : (0 : ℝ) ∈ Icc (v x) (v x₀) := ⟨hneg.le, hx₀pos.le⟩
        obtain ⟨y, hy, hy0⟩ := intermediate_value_Icc' hxge hv_cont.continuousOn h0mem
        have hyx : y < x := by
          by_contra! hle'
          have hEq : y = x := le_antisymm hy.2 hle'
          rw [hEq] at hy0
          exact hz hy0
        have hyT : y ∈ T := by
          rw [hT_def]
          exact ⟨⟨hy0, ⟨by linarith [hy.1, hx₀.1], by linarith⟩⟩, ⟨hy.1, by linarith⟩⟩
        have hβley : β ≤ y := csInf_le hTbdd hyT
        linarith
  -- the maximum point of `v` on `[α, β]`
  obtain ⟨c, hc_mem, hc_max⟩ := isCompact_Icc.exists_isMaxOn
    ⟨α, left_mem_Icc.mpr hα_lt_β.le⟩ (hv_cont.continuousOn.mono (subset_univ _))
  set M := v c with hM_def
  have hM_pos : 0 < M := by
    rw [hM_def]
    exact lt_of_lt_of_le hx₀pos (hc_max ⟨hα_lt_x₀.le, hx₀_lt_β.le⟩)
  have hc_interior : c ∈ Ioo α β := by
    rcases hc_mem with ⟨hαc_le, hcβ_le⟩
    constructor
    · by_contra! h
      have hEq : c = α := le_antisymm h hαc_le
      rw [hM_def, hEq, hαv] at hM_pos
      linarith
    · by_contra! h
      have hEq : c = β := le_antisymm hcβ_le h
      rw [hM_def, hEq, hβv] at hM_pos
      linarith
  have hαc : α < c := hc_interior.1
  have hcβ : c < β := hc_interior.2
  have hderiv_c : deriv v c = 0 :=
    IsLocalMax.deriv_eq_zero (hc_max.isLocalMax (Icc_mem_nhds_iff.mpr hc_interior))
  have hv_nonneg : ∀ x ∈ Icc α β, 0 ≤ v x := by
    intro x hx
    rcases hx with ⟨hαx, hxβ⟩
    by_cases hxe : x = α
    · subst x; exact hαv.ge
    by_cases hxe' : x = β
    · subst x; exact hβv.ge
    exact (hpos_on x ⟨lt_of_le_of_ne hαx (Ne.symm hxe), lt_of_le_of_ne hxβ hxe'⟩).le
  have hv_le_M : ∀ x ∈ Icc α β, v x ≤ M := by
    intro x hx
    rw [hM_def]
    exact hc_max hx
  -- subset relations used for integrability
  have hsub_ab_left : Icc α c ⊆ Icc a b := Icc_subset_Icc ha_α (hcβ.le.trans hβ_b)
  have hsub_ab_right : Icc c β ⊆ Icc a b := Icc_subset_Icc (ha_α.trans hαc.le) hβ_b
  have hsub_left : Icc α c ⊆ Icc α β := Icc_subset_Icc (le_refl _) hcβ.le
  have hsub_right : Icc c β ⊆ Icc α β := Icc_subset_Icc hαc.le (le_refl _)
  have hqL : ContinuousOn q (Icc α c) := hq.mono hsub_ab_left
  have hqR : ContinuousOn q (Icc c β) := hq.mono hsub_ab_right
  have hqaL : ContinuousOn (fun x => |q x|) (Icc α c) := hq_abs_cont.mono hsub_ab_left
  have hqaR : ContinuousOn (fun x => |q x|) (Icc c β) := hq_abs_cont.mono hsub_ab_right
  have hvL : ContinuousOn v (Icc α c) := hv_cont.continuousOn.mono hsub_ab_left
  have hvR : ContinuousOn v (Icc c β) := hv_cont.continuousOn.mono hsub_ab_right
  have hcont_xsubα : ContinuousOn (fun x : ℝ => x - α) (Icc α c) :=
    (continuous_id.sub continuous_const).continuousOn
  have hcont_βsubx : ContinuousOn (fun x : ℝ => β - x) (Icc c β) :=
    (continuous_const.sub continuous_id).continuousOn
  have hcont_csubx : ContinuousOn (fun x : ℝ => c - x) (Icc α c) :=
    (continuous_const.sub continuous_id).continuousOn
  have hcont_xsubc : ContinuousOn (fun x : ℝ => x - c) (Icc c β) :=
    (continuous_id.sub continuous_const).continuousOn
  -- left integral identity: M = ∫_α^c (x-α) q v
  have hleft_id : M = ∫ x in α..c, (x - α) * q x * v x := by
    have hFTC1 : (∫ x in α..c, deriv v x) = v c - v α :=
      integral_deriv_eq_sub (fun x _ => hv_diff.differentiableAt)
        (hv_deriv_cont.intervalIntegrable _ _)
    set g := fun x : ℝ => (x - α) * deriv v x with hg_def
    have hg_deriv : ∀ x ∈ uIcc α c, HasDerivAt g (deriv v x + (x - α) * deriv (deriv v) x) x := by
      intro x _
      have h1 : HasDerivAt (fun t : ℝ => t - α) 1 x := (hasDerivAt_id x).sub_const α
      have h2 : HasDerivAt (deriv v) (deriv (deriv v) x) x :=
        hv_deriv_diff.differentiableAt.hasDerivAt
      have hmul := h1.mul h2
      rw [hg_def]
      have hfun : (fun t : ℝ => t - α) * deriv v = (fun x => (x - α) * deriv v x) := by
        ext t; simp
      have hder : (1 : ℝ) * deriv v x + (x - α) * deriv (deriv v) x =
          deriv v x + (x - α) * deriv (deriv v) x := by ring
      rw [hfun, hder] at hmul
      exact hmul
    have hFTC2 : (∫ x in α..c, (deriv v x + (x - α) * deriv (deriv v) x)) = g c - g α :=
      integral_eq_sub_of_hasDerivAt hg_deriv
        ((hv_deriv_cont.add
          ((continuous_id.sub continuous_const).mul hv_deriv2_cont)).intervalIntegrable _ _)
    have hg_endpoints : g c - g α = 0 := by
      rw [hg_def]
      simp [hderiv_c]
    have hint1 : IntervalIntegrable (deriv v) volume α c :=
      hv_deriv_cont.intervalIntegrable _ _
    have hint2 : IntervalIntegrable (fun x => (x - α) * deriv (deriv v) x) volume α c :=
      ((continuous_id.sub continuous_const).mul hv_deriv2_cont).intervalIntegrable _ _
    have hsum : (∫ x in α..c, deriv v x) + (∫ x in α..c, (x - α) * deriv (deriv v) x) = 0 := by
      have hadd : (∫ x in α..c, (deriv v x + (x - α) * deriv (deriv v) x)) =
          (∫ x in α..c, deriv v x) + (∫ x in α..c, (x - α) * deriv (deriv v) x) := by
        simpa using integral_add hint1 hint2
      rw [← hadd, hFTC2, hg_endpoints]
    have hleft1 : (∫ x in α..c, deriv v x) = -∫ x in α..c, (x - α) * deriv (deriv v) x := by
      linarith
    have hpoint : ∀ x ∈ Ioc α c, (x - α) * deriv (deriv v) x = -((x - α) * q x * v x) := by
      intro x hx
      have hxoo : x ∈ Ioo a b :=
        ⟨lt_of_le_of_lt ha_α hx.1, lt_of_le_of_lt hx.2 (lt_of_lt_of_le hcβ hβ_b)⟩
      rw [hode' x hxoo]
      ring
    have hempty : Ioc c α = ∅ := Ioc_eq_empty (not_lt.mpr hαc.le)
    have hleft2 : (∫ x in α..c, (x - α) * deriv (deriv v) x) = -∫ x in α..c, (x - α) * q x * v x := by
      calc
        (∫ x in α..c, (x - α) * deriv (deriv v) x) = ∫ x in α..c, -((x - α) * q x * v x) :=
          integral_congr_ae' (ae_of_all volume fun x hx => hpoint x hx)
            (ae_of_all volume fun x hx => by simp [hempty] at hx)
        _ = -∫ x in α..c, (x - α) * q x * v x := integral_neg
    calc
      M = v c - v α := by rw [hM_def, hαv, sub_zero]
      _ = ∫ x in α..c, deriv v x := hFTC1.symm
      _ = -∫ x in α..c, (x - α) * deriv (deriv v) x := hleft1
      _ = -(-∫ x in α..c, (x - α) * q x * v x) := by rw [hleft2]
      _ = ∫ x in α..c, (x - α) * q x * v x := by ring
  -- ∫_α^c |q| > 0 (otherwise `v` would be linear on [α,c], contradicting the maximum)
  have hq_int_pos_left : 0 < ∫ x in α..c, |q x| := by
    by_contra! hle
    have hzero : ∫ x in α..c, |q x| = 0 :=
      le_antisymm hle (integral_nonneg hαc.le fun x _ => abs_nonneg _)
    have hq_zero : ∀ x ∈ Icc α c, q x = 0 := by
      have h := eq_zero_of_integral_eq_zero_of_continuousOn_nonneg hαc hqaL
        (fun x _ => abs_nonneg _) hzero
      intro x hx
      have hx' := h x hx
      rwa [abs_eq_zero] at hx'
    have hderiv2_zero : EqOn (deriv (deriv v)) (fun _ => (0 : ℝ)) (Ioo α c) := by
      intro x hx
      have hxoo : x ∈ Ioo a b :=
        ⟨lt_of_le_of_lt ha_α hx.1, lt_trans hx.2 (lt_of_lt_of_le hcβ hβ_b)⟩
      rw [hode' x hxoo, hq_zero x (Ioo_subset_Icc_self hx), zero_mul, neg_zero]
    obtain ⟨k, hk⟩ := IsOpen.exists_is_const_of_deriv_eq_zero isOpen_Ioo isPreconnected_Ioo
      (hv_deriv_diff.differentiableOn (s := Ioo α c)) hderiv2_zero
    have hEqOn : EqOn (deriv v) (fun _ => k) (Icc α c) := by
      have hcl : EqOn (deriv v) (fun _ => k) (closure (Ioo α c)) :=
        Set.EqOn.closure (fun x hx => hk x hx) hv_deriv_cont continuous_const
      rwa [closure_Ioo (ne_of_lt hαc)] at hcl
    have hk_zero : k = 0 := by
      have h := hEqOn (right_mem_Icc.mpr hαc.le)
      rw [hderiv_c] at h
      exact h.symm
    have hderiv_zero_on : ∀ x ∈ Icc α c, deriv v x = 0 := by
      intro x hx
      rw [hEqOn hx, hk_zero]
    have hFTC1 : (∫ x in α..c, deriv v x) = v c - v α :=
      integral_deriv_eq_sub (fun x _ => hv_diff.differentiableAt)
        (hv_deriv_cont.intervalIntegrable _ _)
    have hempty : Ioc c α = ∅ := Ioc_eq_empty (not_lt.mpr hαc.le)
    have hintzero : (∫ x in α..c, deriv v x) = 0 := by
      calc
        (∫ x in α..c, deriv v x) = ∫ _x in α..c, (0 : ℝ) :=
          integral_congr_ae' (ae_of_all volume fun x hx => hderiv_zero_on x (Ioc_subset_Icc_self hx))
            (ae_of_all volume fun x hx => by simp [hempty] at hx)
        _ = 0 := by simp
    rw [hintzero, hαv, sub_zero, ← hM_def] at hFTC1
    linarith
  -- strict inequality: ∫_α^c (x-α)|q| < (c-α) ∫_α^c |q|
  have hstrict_left : (∫ x in α..c, (x - α) * |q x|) < (c - α) * ∫ x in α..c, |q x| := by
    have hempty : Ioc c α = ∅ := Ioc_eq_empty (not_lt.mpr hαc.le)
    have hdiff : (c - α) * (∫ x in α..c, |q x|) - (∫ x in α..c, (x - α) * |q x|) =
        ∫ x in α..c, (c - x) * |q x| := by
      calc
        (c - α) * (∫ x in α..c, |q x|) - (∫ x in α..c, (x - α) * |q x|) =
            (∫ x in α..c, (c - α) * |q x|) - (∫ x in α..c, (x - α) * |q x|) := by
          rw [intervalIntegral.integral_const_mul]
        _ = ∫ x in α..c, ((c - α) * |q x| - (x - α) * |q x|) := by
          have hf1 : IntervalIntegrable (fun x => (c - α) * |q x|) volume α c :=
            (((continuous_const (y := c - α)).continuousOn (s := Icc α c)).mul hqaL).intervalIntegrable_of_Icc hαc.le
          have hf2 : IntervalIntegrable (fun x => (x - α) * |q x|) volume α c :=
            (hcont_xsubα.mul hqaL).intervalIntegrable_of_Icc hαc.le
          simpa using (integral_sub hf1 hf2).symm
        _ = ∫ x in α..c, (c - x) * |q x| :=
          integral_congr_ae' (ae_of_all volume fun x _ => by ring)
            (ae_of_all volume fun x hx => by simp [hempty] at hx)
    have hpos_diff : 0 < ∫ x in α..c, (c - x) * |q x| := by
      obtain ⟨x₁, hx₁, hq₁⟩ := exists_pos_in_Ioo_of_integral_pos hαc hqaL
        (fun x _ => abs_nonneg _) hq_int_pos_left
      have hcont : ContinuousOn (fun x => (c - x) * |q x|) (Icc α c) := hcont_csubx.mul hqaL
      have hnneg : ∀ x ∈ Icc α c, 0 ≤ (c - x) * |q x| :=
        fun x hx => mul_nonneg (sub_nonneg.mpr hx.2) (abs_nonneg _)
      have hpos_at : 0 < (c - x₁) * |q x₁| := mul_pos (sub_pos.mpr hx₁.2) hq₁
      exact integral_pos_of_continuousOn_nonneg_of_pos hαc hcont hnneg
        (Ioo_subset_Icc_self hx₁) hpos_at
    linarith
  -- chain on the left half: M < M * ((c-α) * ∫_α^c |q|)
  have hleft_chain : M < M * ((c - α) * ∫ x in α..c, |q x|) := by
    calc
      M = ∫ x in α..c, (x - α) * q x * v x := hleft_id
      _ ≤ ∫ x in α..c, (x - α) * |q x| * v x := by
        refine integral_mono_on hαc.le
          (((hcont_xsubα.mul hqL).mul hvL).intervalIntegrable_of_Icc hαc.le)
          (((hcont_xsubα.mul hqaL).mul hvL).intervalIntegrable_of_Icc hαc.le)
          (fun x hx => ?_)
        have hxa : 0 ≤ x - α := sub_nonneg.mpr hx.1
        have hvx : 0 ≤ v x := hv_nonneg x (hsub_left hx)
        exact mul_le_mul_of_nonneg_right
          (mul_le_mul_of_nonneg_left (le_abs_self _) hxa) hvx
      _ ≤ ∫ x in α..c, (x - α) * |q x| * M := by
        refine integral_mono_on hαc.le
          (((hcont_xsubα.mul hqaL).mul hvL).intervalIntegrable_of_Icc hαc.le)
          (((hcont_xsubα.mul hqaL).mul (continuous_const.continuousOn (s := Icc α c))).intervalIntegrable_of_Icc hαc.le)
          (fun x hx => ?_)
        have hxa : 0 ≤ x - α := sub_nonneg.mpr hx.1
        exact mul_le_mul_of_nonneg_left (hv_le_M x (hsub_left hx)) (mul_nonneg hxa (abs_nonneg _))
      _ = M * (∫ x in α..c, (x - α) * |q x|) := by
        rw [intervalIntegral.integral_mul_const]
        ring
      _ < M * ((c - α) * ∫ x in α..c, |q x|) := mul_lt_mul_of_pos_left hstrict_left hM_pos
  have hleft_final : 1 < (c - α) * ∫ x in α..c, |q x| := by
    apply lt_of_mul_lt_mul_left ?_ hM_pos.le
    simpa [mul_one] using hleft_chain
  -- right integral identity: M = ∫_c^β (β-x) q v
  have hright_id : M = ∫ x in c..β, (β - x) * q x * v x := by
    have hFTC1 : (∫ x in c..β, deriv v x) = v β - v c :=
      integral_deriv_eq_sub (fun x _ => hv_diff.differentiableAt)
        (hv_deriv_cont.intervalIntegrable _ _)
    set g := fun x : ℝ => (β - x) * deriv v x with hg_def
    have hg_deriv : ∀ x ∈ uIcc c β, HasDerivAt g (-deriv v x + (β - x) * deriv (deriv v) x) x := by
      intro x _
      have h1 : HasDerivAt (fun t : ℝ => β - t) (-1) x := by
        simpa using (hasDerivAt_id x).const_sub β
      have h2 : HasDerivAt (deriv v) (deriv (deriv v) x) x :=
        hv_deriv_diff.differentiableAt.hasDerivAt
      have hmul := h1.mul h2
      rw [hg_def]
      have hfun : (fun t : ℝ => β - t) * deriv v = (fun x => (β - x) * deriv v x) := by
        ext t; simp
      have hder : (-1 : ℝ) * deriv v x + (β - x) * deriv (deriv v) x =
          -deriv v x + (β - x) * deriv (deriv v) x := by ring
      rw [hfun, hder] at hmul
      exact hmul
    have hFTC2 : (∫ x in c..β, (-deriv v x + (β - x) * deriv (deriv v) x)) = g β - g c :=
      integral_eq_sub_of_hasDerivAt hg_deriv
        ((hv_deriv_cont.neg.add
          ((continuous_const.sub continuous_id).mul hv_deriv2_cont)).intervalIntegrable _ _)
    have hg_endpoints : g β - g c = 0 := by
      rw [hg_def]
      simp [hderiv_c]
    have hint1 : IntervalIntegrable (deriv v) volume c β :=
      hv_deriv_cont.intervalIntegrable _ _
    have hint2 : IntervalIntegrable (fun x => (β - x) * deriv (deriv v) x) volume c β :=
      ((continuous_const.sub continuous_id).mul hv_deriv2_cont).intervalIntegrable _ _
    have hsum : (∫ x in c..β, deriv v x) = ∫ x in c..β, (β - x) * deriv (deriv v) x := by
      have hadd : (∫ x in c..β, (-deriv v x + (β - x) * deriv (deriv v) x)) =
          (∫ x in c..β, -deriv v x) + (∫ x in c..β, (β - x) * deriv (deriv v) x) := by
        simpa [Pi.neg_apply] using integral_add (hint1.neg (a := c) (b := β)) hint2
      have hnegint : (∫ x in c..β, -deriv v x) = -(∫ x in c..β, deriv v x) := integral_neg
      rw [hadd, hnegint, hg_endpoints] at hFTC2
      linarith
    have hpoint : ∀ x ∈ Ioc c β, (β - x) * deriv (deriv v) x = -((β - x) * q x * v x) := by
      intro x hx
      by_cases hxβ : x = β
      · subst x; simp
      · have hxoo : x ∈ Ioo a b := by
          have hxlt : x < β := lt_of_le_of_ne hx.2 hxβ
          exact ⟨lt_of_le_of_lt ha_α (lt_trans hαc hx.1), lt_of_lt_of_le hxlt hβ_b⟩
        rw [hode' x hxoo]
        ring
    have hempty : Ioc β c = ∅ := Ioc_eq_empty (not_lt.mpr hcβ.le)
    have hright2 : (∫ x in c..β, (β - x) * deriv (deriv v) x) = -∫ x in c..β, (β - x) * q x * v x := by
      calc
        (∫ x in c..β, (β - x) * deriv (deriv v) x) = ∫ x in c..β, -((β - x) * q x * v x) :=
          integral_congr_ae' (ae_of_all volume fun x hx => hpoint x hx)
            (ae_of_all volume fun x hx => by simp [hempty] at hx)
        _ = -∫ x in c..β, (β - x) * q x * v x := integral_neg
    calc
      M = v c - v β := by rw [hM_def, hβv, sub_zero]
      _ = -(v β - v c) := by ring
      _ = -(∫ x in c..β, deriv v x) := by rw [hFTC1]
      _ = -∫ x in c..β, (β - x) * deriv (deriv v) x := by rw [hsum]
      _ = -(-∫ x in c..β, (β - x) * q x * v x) := by rw [hright2]
      _ = ∫ x in c..β, (β - x) * q x * v x := by ring
  have hq_int_pos_right : 0 < ∫ x in c..β, |q x| := by
    by_contra! hle
    have hzero : ∫ x in c..β, |q x| = 0 :=
      le_antisymm hle (integral_nonneg hcβ.le fun x _ => abs_nonneg _)
    have hq_zero : ∀ x ∈ Icc c β, q x = 0 := by
      have h := eq_zero_of_integral_eq_zero_of_continuousOn_nonneg hcβ hqaR
        (fun x _ => abs_nonneg _) hzero
      intro x hx
      have hx' := h x hx
      rwa [abs_eq_zero] at hx'
    have hderiv2_zero : EqOn (deriv (deriv v)) (fun _ => (0 : ℝ)) (Ioo c β) := by
      intro x hx
      have hxoo : x ∈ Ioo a b :=
        ⟨lt_of_le_of_lt ha_α (lt_trans hαc hx.1), lt_of_lt_of_le hx.2 hβ_b⟩
      rw [hode' x hxoo, hq_zero x (Ioo_subset_Icc_self hx), zero_mul, neg_zero]
    obtain ⟨k, hk⟩ := IsOpen.exists_is_const_of_deriv_eq_zero isOpen_Ioo isPreconnected_Ioo
      (hv_deriv_diff.differentiableOn (s := Ioo c β)) hderiv2_zero
    have hEqOn : EqOn (deriv v) (fun _ => k) (Icc c β) := by
      have hcl : EqOn (deriv v) (fun _ => k) (closure (Ioo c β)) :=
        Set.EqOn.closure (fun x hx => hk x hx) hv_deriv_cont continuous_const
      rwa [closure_Ioo (ne_of_lt hcβ)] at hcl
    have hk_zero : k = 0 := by
      have h := hEqOn (left_mem_Icc.mpr hcβ.le)
      rw [hderiv_c] at h
      exact h.symm
    have hderiv_zero_on : ∀ x ∈ Icc c β, deriv v x = 0 := by
      intro x hx
      rw [hEqOn hx, hk_zero]
    have hFTC1 : (∫ x in c..β, deriv v x) = v β - v c :=
      integral_deriv_eq_sub (fun x _ => hv_diff.differentiableAt)
        (hv_deriv_cont.intervalIntegrable _ _)
    have hempty : Ioc β c = ∅ := Ioc_eq_empty (not_lt.mpr hcβ.le)
    have hintzero : (∫ x in c..β, deriv v x) = 0 := by
      calc
        (∫ x in c..β, deriv v x) = ∫ _x in c..β, (0 : ℝ) :=
          integral_congr_ae' (ae_of_all volume fun x hx => hderiv_zero_on x (Ioc_subset_Icc_self hx))
            (ae_of_all volume fun x hx => by simp [hempty] at hx)
        _ = 0 := by simp
    rw [hintzero, hβv, ← hM_def] at hFTC1
    linarith
  have hstrict_right : (∫ x in c..β, (β - x) * |q x|) < (β - c) * ∫ x in c..β, |q x| := by
    have hempty : Ioc β c = ∅ := Ioc_eq_empty (not_lt.mpr hcβ.le)
    have hdiff : (β - c) * (∫ x in c..β, |q x|) - (∫ x in c..β, (β - x) * |q x|) =
        ∫ x in c..β, (x - c) * |q x| := by
      calc
        (β - c) * (∫ x in c..β, |q x|) - (∫ x in c..β, (β - x) * |q x|) =
            (∫ x in c..β, (β - c) * |q x|) - (∫ x in c..β, (β - x) * |q x|) := by
          rw [intervalIntegral.integral_const_mul]
        _ = ∫ x in c..β, ((β - c) * |q x| - (β - x) * |q x|) := by
          have hf1 : IntervalIntegrable (fun x => (β - c) * |q x|) volume c β :=
            (((continuous_const (y := β - c)).continuousOn (s := Icc c β)).mul hqaR).intervalIntegrable_of_Icc hcβ.le
          have hf2 : IntervalIntegrable (fun x => (β - x) * |q x|) volume c β :=
            (hcont_βsubx.mul hqaR).intervalIntegrable_of_Icc hcβ.le
          simpa using (integral_sub hf1 hf2).symm
        _ = ∫ x in c..β, (x - c) * |q x| :=
          integral_congr_ae' (ae_of_all volume fun x _ => by ring)
            (ae_of_all volume fun x hx => by simp [hempty] at hx)
    have hpos_diff : 0 < ∫ x in c..β, (x - c) * |q x| := by
      obtain ⟨x₁, hx₁, hq₁⟩ := exists_pos_in_Ioo_of_integral_pos hcβ hqaR
        (fun x _ => abs_nonneg _) hq_int_pos_right
      have hcont : ContinuousOn (fun x => (x - c) * |q x|) (Icc c β) := hcont_xsubc.mul hqaR
      have hnneg : ∀ x ∈ Icc c β, 0 ≤ (x - c) * |q x| :=
        fun x hx => mul_nonneg (sub_nonneg.mpr hx.1) (abs_nonneg _)
      have hpos_at : 0 < (x₁ - c) * |q x₁| := mul_pos (sub_pos.mpr hx₁.1) hq₁
      exact integral_pos_of_continuousOn_nonneg_of_pos hcβ hcont hnneg
        (Ioo_subset_Icc_self hx₁) hpos_at
    linarith
  have hright_chain : M < M * ((β - c) * ∫ x in c..β, |q x|) := by
    calc
      M = ∫ x in c..β, (β - x) * q x * v x := hright_id
      _ ≤ ∫ x in c..β, (β - x) * |q x| * v x := by
        refine integral_mono_on hcβ.le
          (((hcont_βsubx.mul hqR).mul hvR).intervalIntegrable_of_Icc hcβ.le)
          (((hcont_βsubx.mul hqaR).mul hvR).intervalIntegrable_of_Icc hcβ.le)
          (fun x hx => ?_)
        have hxb : 0 ≤ β - x := sub_nonneg.mpr hx.2
        have hvx : 0 ≤ v x := hv_nonneg x (hsub_right hx)
        exact mul_le_mul_of_nonneg_right
          (mul_le_mul_of_nonneg_left (le_abs_self _) hxb) hvx
      _ ≤ ∫ x in c..β, (β - x) * |q x| * M := by
        refine integral_mono_on hcβ.le
          (((hcont_βsubx.mul hqaR).mul hvR).intervalIntegrable_of_Icc hcβ.le)
          (((hcont_βsubx.mul hqaR).mul (continuous_const.continuousOn (s := Icc c β))).intervalIntegrable_of_Icc hcβ.le)
          (fun x hx => ?_)
        have hxb : 0 ≤ β - x := sub_nonneg.mpr hx.2
        exact mul_le_mul_of_nonneg_left (hv_le_M x (hsub_right hx)) (mul_nonneg hxb (abs_nonneg _))
      _ = M * (∫ x in c..β, (β - x) * |q x|) := by
        rw [intervalIntegral.integral_mul_const]
        ring
      _ < M * ((β - c) * ∫ x in c..β, |q x|) := mul_lt_mul_of_pos_left hstrict_right hM_pos
  have hright_final : 1 < (β - c) * ∫ x in c..β, |q x| := by
    apply lt_of_mul_lt_mul_left ?_ hM_pos.le
    simpa [mul_one] using hright_chain
  -- combine the two halves
  have hsum_int : (∫ x in α..c, |q x|) + (∫ x in c..β, |q x|) = ∫ x in α..β, |q x| :=
    integral_add_adjacent_intervals
      (hqaL.intervalIntegrable_of_Icc hαc.le)
      (hqaR.intervalIntegrable_of_Icc hcβ.le)
  have h_gt : 4 / (β - α) < ∫ x in α..β, |q x| := by
    rw [← hsum_int]
    have h1 : 1 / (c - α) < ∫ x in α..c, |q x| := by
      have hx : 0 < c - α := sub_pos.mpr hαc
      exact (div_lt_iff₀ hx).mpr (by simpa [mul_comm] using hleft_final)
    have h2 : 1 / (β - c) < ∫ x in c..β, |q x| := by
      have hy : 0 < β - c := sub_pos.mpr hcβ
      exact (div_lt_iff₀ hy).mpr (by simpa [mul_comm] using hright_final)
    have hamhm : 4 / (β - α) ≤ 1 / (c - α) + 1 / (β - c) := by
      have hx : 0 < c - α := sub_pos.mpr hαc
      have hy : 0 < β - c := sub_pos.mpr hcβ
      have hxy : 0 < (c - α) + (β - c) := add_pos hx hy
      have hsum' : (c - α) + (β - c) = β - α := by ring
      rw [← hsum']
      have h_eq : 1 / (c - α) + 1 / (β - c) - 4 / ((c - α) + (β - c)) =
          ((c - α) - (β - c)) ^ 2 / ((c - α) * (β - c) * ((c - α) + (β - c))) := by
        field_simp [hx.ne', hy.ne', hxy.ne']
        ring
      have hden : 0 < (c - α) * (β - c) * ((c - α) + (β - c)) := mul_pos (mul_pos hx hy) hxy
      have h_nonneg : 0 ≤ ((c - α) - (β - c)) ^ 2 / ((c - α) * (β - c) * ((c - α) + (β - c))) :=
        div_nonneg (sq_nonneg _) hden.le
      linarith
    linarith
  have h_final : 4 < (β - α) * ∫ x in α..β, |q x| := by
    have hpos' : 0 < β - α := sub_pos.mpr hα_lt_β
    have h := (div_lt_iff₀ hpos').mp h_gt
    simpa [mul_comm] using h
  -- extend from [α, β] to [a, b]
  have h_int_mono : (∫ x in α..β, |q x|) ≤ ∫ x in a..b, |q x| :=
    integral_mono_interval ha_α hα_lt_β.le hβ_b
      ((ae_restrict_iff' measurableSet_Ioc).mpr (ae_of_all volume fun x _ => abs_nonneg _))
      (hq_abs_cont.intervalIntegrable_of_Icc hab.le)
  have h_nonneg_int : 0 ≤ ∫ x in α..β, |q x| :=
    integral_nonneg hα_lt_β.le fun x _ => abs_nonneg _
  have hprod : (β - α) * (∫ x in α..β, |q x|) ≤ (b - a) * (∫ x in a..b, |q x|) :=
    mul_le_mul (by linarith) h_int_mono h_nonneg_int (by linarith)
  linarith

/-! ## The theorem -/

/-- `deriv (-f) x = - deriv f x` for everywhere-differentiable `f`. -/
lemma deriv_neg_eq (f : ℝ → ℝ) (hf : Differentiable ℝ f) (x : ℝ) : deriv (-f) x = -deriv f x :=
  ((hf x).hasDerivAt.neg).deriv

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  obtain ⟨x₀, hx₀, hx₀ne⟩ := hne
  rcases lt_trichotomy (u x₀) 0 with hneg | hzero | hpos
  · have hu_diff : Differentiable ℝ u := hu.differentiable (by norm_num)
    have hud_diff : Differentiable ℝ (deriv u) := hu.differentiable_deriv_two
    have h1 : deriv (-u) = -deriv u := funext fun x => deriv_neg_eq u hu_diff x
    have h2 : ∀ x, deriv (deriv (-u)) x = -deriv (deriv u) x := by
      intro x
      rw [h1]
      exact deriv_neg_eq (deriv u) hud_diff x
    have hode_neg : ∀ x ∈ Set.Ioo a b, deriv (deriv (-u)) x + q x * (-u) x = 0 := by
      intro x hx
      have h := hode x hx
      rw [h2 x]
      simp only [Pi.neg_apply, mul_neg]
      linarith
    have hpos_neg : ∃ x ∈ Set.Ioo a b, 0 < (-u) x :=
      ⟨x₀, hx₀, by simpa using neg_pos.mpr hneg⟩
    exact lyapunov_core q (-u) a b hab hq (hu.neg) hode_neg (by simp [ha]) (by simp [hb]) hpos_neg
  · exact (hx₀ne hzero).elim
  · exact lyapunov_core q u a b hab hq hu hode ha hb ⟨x₀, hx₀, hpos⟩
