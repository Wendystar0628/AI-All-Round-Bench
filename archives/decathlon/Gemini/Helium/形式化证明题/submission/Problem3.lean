import Mathlib.Algebra.Polynomial.Eval.Defs
import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Analysis.SpecialFunctions.Pow.Real
import Mathlib.Tactic

private lemma complex_root_norm_ten_sub_gt_one (f : Polynomial ℤ)
    (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf0 : f ≠ 0)
    (α : ℂ) (hα : (f.map (Int.castRingHom ℂ)).eval α = 0) :
    1 < ‖(10 : ℂ) - α‖ := by
  by_cases hre : α.re ≤ 0
  · have h1 : (10 : ℝ) ≤ ((10 : ℂ) - α).re := by simp; linarith
    have h2 : |((10 : ℂ) - α).re| ≤ ‖(10 : ℂ) - α‖ := Complex.abs_re_le_norm _
    rw [abs_of_nonneg (by linarith)] at h2
    linarith
  · push Not at hre
    suffices hlt : ‖α‖ < 4 by
      have htri : ‖(10 : ℂ)‖ ≤ ‖(10 : ℂ) - α‖ + ‖α‖ := by
        simpa using norm_add_le ((10 : ℂ) - α) α
      have h10 : ‖(10 : ℂ)‖ = 10 := by norm_num
      linarith
    by_contra hge
    push Not at hge
    have hα_ne : α ≠ 0 := by
      intro h; simp [h] at hge; linarith
    set n := f.natDegree
    have han_ge1 : (1 : ℝ) ≤ (f.coeff n : ℝ) := by
      have hpos : f.coeff n ≠ 0 := Polynomial.leadingCoeff_ne_zero.mpr hf0
      have hnn := (hdigit n).1
      have : (1 : ℤ) ≤ f.coeff n := by omega
      exact_mod_cast this
    have heval : ∑ k ∈ Finset.range (n + 1), (f.coeff k : ℂ) * α ^ k = 0 := by
      rw [Polynomial.eval_map, Polynomial.eval₂_eq_sum_range] at hα
      simpa using hα
    have hdiv : ∑ k ∈ Finset.range (n + 1), (f.coeff k : ℂ) * (α⁻¹) ^ (n - k) = 0 := by
      have h := congr_arg (fun z : ℂ => z * (α⁻¹) ^ n) heval
      rw [zero_mul, Finset.sum_mul] at h
      refine (Finset.sum_congr rfl fun k hk => ?_).symm.trans h
      have hkn : k ≤ n := Nat.lt_succ_iff.mp (Finset.mem_range.mp hk)
      rw [mul_assoc]
      congr 1
      symm
      calc (α⁻¹) ^ (n - k) = 1 * (α⁻¹) ^ (n - k) := (one_mul _).symm
        _ = (α ^ k * (α⁻¹) ^ k) * (α⁻¹) ^ (n - k) := by
            rw [← mul_pow, mul_inv_cancel₀ hα_ne, one_pow]
        _ = α ^ k * ((α⁻¹) ^ k * (α⁻¹) ^ (n - k)) := by ring
        _ = α ^ k * (α⁻¹) ^ n := by rw [← pow_add, Nat.add_sub_of_le hkn]
    have hre0 : ∑ k ∈ Finset.range (n + 1), (f.coeff k : ℝ) * ((α⁻¹) ^ (n - k)).re = 0 := by
      have h := congr_arg Complex.re hdiv
      simp only [Complex.zero_re, Complex.re_sum] at h
      convert h using 2 with k _
      simp [Complex.mul_re]
    rw [Finset.sum_range_succ] at hre0
    simp only [Nat.sub_self, pow_zero, Complex.one_re, mul_one] at hre0
    -- Split off k = n - 1 if n ≥ 1
    have hsum_ge : -(3 / 4 : ℝ) ≤ ∑ k ∈ Finset.range n, (f.coeff k : ℝ) * ((α⁻¹) ^ (n - k)).re := by
      have hterm_ge : ∀ k ∈ Finset.range n,
          (if k + 1 = n then (0 : ℝ) else -(9 * ((1 / 4 : ℝ) ^ (n - k)))) ≤
            (f.coeff k : ℝ) * ((α⁻¹) ^ (n - k)).re := by
        intro k hk
        have hkn : k < n := Finset.mem_range.mp hk
        have hck_nn : (0 : ℝ) ≤ (f.coeff k : ℝ) := by exact_mod_cast (hdigit k).1
        have hck_le : (f.coeff k : ℝ) ≤ 9 := by exact_mod_cast (hdigit k).2
        split_ifs with h1
        · have hsub : n - k = 1 := by omega
          rw [hsub, pow_one]
          apply mul_nonneg hck_nn
          rw [Complex.inv_re]
          exact div_nonneg hre.le (Complex.normSq_nonneg α)
        · have habs : |((α⁻¹) ^ (n - k)).re| ≤ (1 / 4 : ℝ) ^ (n - k) := by
            calc |((α⁻¹) ^ (n - k)).re|
                ≤ ‖(α⁻¹) ^ (n - k)‖ := Complex.abs_re_le_norm _
              _ = (‖α‖⁻¹) ^ (n - k) := by rw [norm_pow, norm_inv]
              _ ≤ (1 / 4 : ℝ) ^ (n - k) := by
                  gcongr
                  rw [one_div]
                  exact inv_anti₀ (by norm_num) hge
          have hge' : -((1 / 4 : ℝ) ^ (n - k)) ≤ ((α⁻¹) ^ (n - k)).re := by
            linarith [(abs_le.mp habs).1]
          nlinarith [pow_nonneg (show (0 : ℝ) ≤ 1 / 4 by norm_num) (n - k)]
      refine le_trans ?_ (Finset.sum_le_sum hterm_ge)
      have hgeom : ∑ k ∈ Finset.range n,
          (if k + 1 = n then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (n - k)) ≤ 3 / 4 := by
        have hsub : ∑ k ∈ Finset.range n,
            (if k + 1 = n then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (n - k)) ≤
            9 * (1 / 4 : ℝ) ^ 2 * ∑ j ∈ Finset.range n, (1 / 4 : ℝ) ^ j := by
          rw [Finset.mul_sum]
          have hreind : ∑ k ∈ Finset.range n,
              (if k + 1 = n then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (n - k)) =
              ∑ j ∈ Finset.range n, (if j = 0 then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (j + 1)) := by
            refine Finset.sum_bij (fun k _ => n - 1 - k) ?_ ?_ ?_ ?_
            · intro k hk; simp only [Finset.mem_range] at hk ⊢; omega
            · intro a ha b hb hab; simp only [Finset.mem_range] at ha hb; omega
            · intro j hj; simp only [Finset.mem_range] at hj
              exact ⟨n - 1 - j, Finset.mem_range.mpr (by omega), by omega⟩
            · intro k hk; simp only [Finset.mem_range] at hk
              by_cases h1 : k + 1 = n
              · simp [h1, show n - 1 - k = 0 by omega]
              · simp [h1, show n - 1 - k ≠ 0 by omega, show n - 1 - k + 1 = n - k by omega]
          rw [hreind]
          have hreind2 : ∑ j ∈ Finset.range n,
              (if j = 0 then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (j + 1)) ≤
              ∑ j ∈ Finset.range n, 9 * (1 / 4 : ℝ) ^ 2 * (1 / 4 : ℝ) ^ j := by
            cases n with
            | zero => simp
            | succ m =>
              rw [Finset.sum_range_succ']
              simp only [↓reduceIte, add_zero]
              rw [Finset.sum_range_succ]
              have hlast : 0 ≤ 9 * (1 / 4 : ℝ) ^ 2 * (1 / 4 : ℝ) ^ m := by positivity
              have hmid : ∑ j ∈ Finset.range m,
                  (if j + 1 = 0 then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (j + 1 + 1)) =
                  ∑ j ∈ Finset.range m, 9 * (1 / 4 : ℝ) ^ 2 * (1 / 4 : ℝ) ^ j := by
                refine Finset.sum_congr rfl fun j _ => ?_
                simp [pow_add]; ring
              linarith
          exact hreind2
        have hg : ∑ j ∈ Finset.range n, (1 / 4 : ℝ) ^ j ≤ 4 / 3 := by
          rw [geom_sum_eq (by norm_num : (1 / 4 : ℝ) ≠ 1)]
          have hp : 0 ≤ (1 / 4 : ℝ) ^ n := by positivity
          have : ((1 / 4 : ℝ) ^ n - 1) / (1 / 4 - 1) = (4 / 3 : ℝ) * (1 - (1 / 4 : ℝ) ^ n) := by ring
          linarith
        nlinarith
      have hneg : ∑ k ∈ Finset.range n,
          (if k + 1 = n then (0 : ℝ) else -(9 * (1 / 4 : ℝ) ^ (n - k))) =
          -(∑ k ∈ Finset.range n, (if k + 1 = n then (0 : ℝ) else 9 * (1 / 4 : ℝ) ^ (n - k))) := by
        rw [← Finset.sum_neg_distrib]
        refine Finset.sum_congr rfl fun k _ => ?_
        split_ifs <;> simp
      linarith
    linarith

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have hf0 : f ≠ 0 := by
    rintro rfl; exact hp.ne_zero (by simp)
  have hnot_unit : ¬ IsUnit f := by
    intro hu
    exact hp.not_isUnit (hu.map (evalRingHom 10))
  refine ⟨hnot_unit, fun g h hgh => ?_⟩
  have hev : f.eval 10 = g.eval 10 * h.eval 10 := by rw [hgh, eval_mul]
  have hunit_eval : ∀ a b : ℤ[X], f = a * b → IsUnit (a.eval 10) → IsUnit a := by
    intro a b hab hua
    have ha0 : a ≠ 0 := by rintro rfl; simp at hab; exact hf0 hab
    suffices hdeg0 : a.natDegree = 0 by
      rw [eq_C_of_natDegree_eq_zero hdeg0]
      have hce : a.coeff 0 = a.eval 10 := by
        conv_rhs => rw [eq_C_of_natDegree_eq_zero hdeg0, eval_C]
      rw [hce]
      exact hua.map C
    by_contra hdeg_ne
    have hdeg_pos : 0 < a.natDegree := Nat.pos_of_ne_zero hdeg_ne
    set aC : ℂ[X] := a.map (Int.castRingHom ℂ)
    have haC_ne : aC ≠ 0 := by
      intro hz; apply ha0; ext k
      have := congr_arg (fun q : ℂ[X] => q.coeff k) hz
      simpa [aC] using this
    have hsplit : aC.Splits := IsAlgClosed.splits aC
    have hfact := hsplit.eq_prod_roots
    have heval10 := congr_arg (Polynomial.eval (10 : ℂ)) hfact
    rw [eval_mul, eval_C, eval_multiset_prod] at heval10
    have hlhs : ‖aC.eval (10 : ℂ)‖ = 1 := by
      have h1 : aC.eval (10 : ℂ) = ((a.eval 10 : ℤ) : ℂ) := by
        simp [aC, eval_map]
      rw [h1]
      rcases Int.isUnit_iff.mp hua with hu1 | hu1 <;> simp [hu1]
    have hlc_ge : (1 : ℝ) ≤ ‖aC.leadingCoeff‖ := by
      have h1 : aC.leadingCoeff = ((a.leadingCoeff : ℤ) : ℂ) := by
        rw [leadingCoeff_map_of_leadingCoeff_ne_zero _ (by
          simp [leadingCoeff_ne_zero.mpr ha0])]
        simp
      rw [h1, Complex.norm_intCast]
      have : a.leadingCoeff ≠ 0 := leadingCoeff_ne_zero.mpr ha0
      have : (1 : ℤ) ≤ |a.leadingCoeff| := Int.one_le_abs this
      exact_mod_cast this
    have hroots_card : aC.roots.card = a.natDegree := by
      rw [hsplit.natDegree_eq_card_roots.symm]
      exact natDegree_map_eq_of_injective Int.cast_injective a
    have hroots_gt : ∀ α ∈ aC.roots, 1 < ‖(10 : ℂ) - α‖ := by
      intro α hα
      have ha_root : aC.eval α = 0 := (mem_roots haC_ne).mp hα
      have hf_root : (f.map (Int.castRingHom ℂ)).eval α = 0 := by
        rw [hab, Polynomial.map_mul, eval_mul, ha_root, zero_mul]
      exact complex_root_norm_ten_sub_gt_one f hdigit hf0 α hf_root
    have hprod_gt : 1 < ‖(aC.roots.map fun α => (10 : ℂ) - α).prod‖ := by
      have hnorm_prod : ‖(aC.roots.map fun α => (10 : ℂ) - α).prod‖ =
          (aC.roots.map fun α => ‖(10 : ℂ) - α‖).prod := by
        simp
      rw [hnorm_prod]
      have hne : aC.roots ≠ 0 := by
        intro hz; simp [hz] at hroots_card; omega
      obtain ⟨α₀, hα₀⟩ := Multiset.exists_mem_of_ne_zero hne
      have hcons : aC.roots = α₀ ::ₘ aC.roots.erase α₀ := (Multiset.cons_erase hα₀).symm
      rw [hcons, Multiset.map_cons, Multiset.prod_cons]
      have h1 : 1 < ‖(10 : ℂ) - α₀‖ := hroots_gt α₀ hα₀
      have h2 : 1 ≤ ((aC.roots.erase α₀).map fun α => ‖(10 : ℂ) - α‖).prod := by
        refine Multiset.one_le_prod fun x hx => ?_
        obtain ⟨β, hβ, rfl⟩ := Multiset.mem_map.mp hx
        exact (hroots_gt β (Multiset.mem_of_mem_erase hβ)).le
      nlinarith
    have hnorm_eq : 1 = ‖aC.leadingCoeff‖ * ‖(aC.roots.map fun α => (10 : ℂ) - α).prod‖ := by
      rw [← hlhs, heval10, norm_mul]
      congr 2
      simp [eval_sub, eval_X, eval_C]
    nlinarith
  rcases hp.dvd_or_dvd (show f.eval 10 ∣ g.eval 10 * h.eval 10 from hev.dvd) with h1 | h1
  · right
    obtain ⟨u, hu⟩ := h1
    have hmul : f.eval 10 * 1 = f.eval 10 * (u * h.eval 10) := by
      rw [mul_one]; conv_lhs => rw [hev, hu]
      ring
    have hinv : h.eval 10 * u = 1 := by
      have := mul_left_cancel₀ hp.ne_zero hmul
      linarith
    exact hunit_eval h g (by rw [hgh, mul_comm]) (isUnit_iff_exists_inv.mpr ⟨u, hinv⟩)
  · left
    obtain ⟨u, hu⟩ := h1
    have hmul : f.eval 10 * 1 = f.eval 10 * (u * g.eval 10) := by
      rw [mul_one]; conv_lhs => rw [hev, hu]
      ring
    have hinv : g.eval 10 * u = 1 := by
      have := mul_left_cancel₀ hp.ne_zero hmul
      linarith
    exact hunit_eval g h hgh (isUnit_iff_exists_inv.mpr ⟨u, hinv⟩)
