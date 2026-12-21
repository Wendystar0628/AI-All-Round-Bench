import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Algebra.Polynomial.Splits
import Mathlib.Algebra.Order.BigOperators.Group.Finset
import Mathlib.Analysis.Normed.Ring.Basic

open Polynomial

lemma geom9_le (m : ℕ) : ∑ i ∈ Finset.range m, ((9 : ℝ)⁻¹) ^ i ≤ 2 := by
  induction m with
  | zero => simp
  | succ m ih =>
    have h1 : ∑ i ∈ Finset.range (m + 1), ((9 : ℝ)⁻¹) ^ i =
        1 + (9 : ℝ)⁻¹ * ∑ i ∈ Finset.range m, ((9 : ℝ)⁻¹) ^ i := by
      rw [Finset.sum_range_succ']
      have h2 : ∑ i ∈ Finset.range m, ((9 : ℝ)⁻¹) ^ (i + 1) =
          (9 : ℝ)⁻¹ * ∑ i ∈ Finset.range m, ((9 : ℝ)⁻¹) ^ i := by
        rw [Finset.mul_sum]
        refine Finset.sum_congr rfl fun i _ => by ring
      rw [h2, pow_zero]
      ring
    rw [h1]
    linarith [ih, (by norm_num : (0 : ℝ) ≤ (9 : ℝ)⁻¹)]

lemma tail_bound (n : ℕ) :
    ∑ i ∈ Finset.Ico 3 (n + 1), (9 : ℝ) * ((9 : ℝ)⁻¹) ^ i ≤ 2 / 81 := by
  rw [Finset.sum_Ico_eq_sum_range]
  have hsub : n + 1 - 3 = n - 2 := by omega
  rw [hsub]
  have h2 : ∑ i ∈ Finset.range (n - 2), (9 : ℝ) * ((9 : ℝ)⁻¹) ^ (3 + i) =
      (1 / 81 : ℝ) * ∑ i ∈ Finset.range (n - 2), ((9 : ℝ)⁻¹) ^ i := by
    rw [Finset.mul_sum]
    refine Finset.sum_congr rfl fun i _ => ?_
    have h3 : (9 : ℝ) * ((9 : ℝ)⁻¹) ^ (3 + i) =
        (9 * ((9 : ℝ)⁻¹) ^ 3) * ((9 : ℝ)⁻¹) ^ i := by rw [pow_add]; ring
    rw [h3]
    norm_num
  rw [h2]
  have h4 := geom9_le (n - 2)
  linarith

/-- A polynomial with coefficients in `{0,...,9}` has no root in the closed disc of radius `1`
centered at `10`. -/
lemma no_root_in_disk (f : ℤ[X]) (hd : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf : f ≠ 0)
    (α : ℂ) (hα : (f.map (algebraMap ℤ ℂ)).eval α = 0) : 1 < ‖(10 : ℂ) - α‖ := by
  by_contra hle
  have hle' : ‖(10 : ℂ) - α‖ ≤ 1 := not_lt.mp hle
  have hre' : |(10 : ℝ) - α.re| ≤ 1 := by
    have h := Complex.abs_re_le_norm ((10 : ℂ) - α)
    simpa using h.trans hle'
  have hre : 9 ≤ α.re := by linarith [abs_le.mp hre']
  have him' : |α.im| ≤ 1 := by
    have h := Complex.abs_im_le_norm ((10 : ℂ) - α)
    simpa using h.trans hle'
  have him : α.im ^ 2 ≤ 1 := by rw [sq_le_one_iff_abs_le_one]; exact him'
  have hα0 : α ≠ 0 := by
    intro h
    rw [h] at hre
    simp at hre
    linarith
  have hnormα : 9 ≤ ‖α‖ := hre.trans (Complex.re_le_norm α)
  have hz : ‖α⁻¹‖ ≤ (9 : ℝ)⁻¹ := by
    rw [norm_inv]
    exact inv_anti₀ (by norm_num) hnormα
  set n := f.natDegree
  have hn1 : 1 ≤ f.coeff n := by
    have h0 : f.coeff n ≠ 0 := Polynomial.leadingCoeff_ne_zero.mpr hf
    have := hd n
    omega
  have heval : ∑ i ∈ Finset.range (n + 1), (f.coeff i : ℂ) * α ^ i = 0 := by
    have h2 : (f.map (algebraMap ℤ ℂ)).natDegree < n + 1 := by
      have := Polynomial.natDegree_map_le (p := f) (f := algebraMap ℤ ℂ)
      omega
    rw [Polynomial.eval_eq_sum_range' h2 α] at hα
    simp only [Polynomial.coeff_map] at hα
    exact hα
  have hmul : ∑ i ∈ Finset.range (n + 1), (f.coeff i : ℂ) * (α⁻¹) ^ (n - i) = 0 := by
    have h0 : (∑ i ∈ Finset.range (n + 1), (f.coeff i : ℂ) * α ^ i) * (α⁻¹) ^ n = 0 := by
      rw [heval, zero_mul]
    rw [Finset.sum_mul] at h0
    rw [← h0]
    refine Finset.sum_congr rfl fun i hi => ?_
    have hin : i ≤ n := Nat.lt_succ_iff.mp (Finset.mem_range.mp hi)
    rw [mul_assoc]
    congr 1
    have hsub : n - i + i = n := Nat.sub_add_cancel hin
    have hkey : α ^ i * (α⁻¹) ^ n = (α⁻¹) ^ (n - i) := by
      calc α ^ i * (α⁻¹) ^ n = α ^ i * (α⁻¹) ^ (n - i + i) := by rw [hsub]
        _ = α ^ i * ((α⁻¹) ^ (n - i) * (α⁻¹) ^ i) := by rw [pow_add]
        _ = (α⁻¹) ^ (n - i) * (α ^ i * (α⁻¹) ^ i) := by ring
        _ = (α⁻¹) ^ (n - i) * 1 := by
            have h1 : α ^ i * (α⁻¹) ^ i = 1 := by
              rw [inv_pow, mul_inv_cancel₀ (pow_ne_zero i hα0)]
            rw [h1]
        _ = (α⁻¹) ^ (n - i) := mul_one _
    exact hkey.symm
  have hrev : ∑ i ∈ Finset.range (n + 1), (f.coeff (n - i) : ℂ) * (α⁻¹) ^ i = 0 := by
    have h := Finset.sum_range_reflect (fun i => (f.coeff i : ℂ) * (α⁻¹) ^ (n - i)) (n + 1)
    simp only [Nat.add_sub_cancel] at h
    have h' : ∑ i ∈ Finset.range (n + 1), (f.coeff (n - i) : ℂ) * (α⁻¹) ^ i =
        ∑ i ∈ Finset.range (n + 1), (f.coeff (n - i) : ℂ) * (α⁻¹) ^ (n - (n - i)) := by
      refine Finset.sum_congr rfl fun i hi => ?_
      have hin : i ≤ n := Nat.lt_succ_iff.mp (Finset.mem_range.mp hi)
      rw [Nat.sub_sub_self hin]
    rw [h', h]
    exact hmul
  set b : ℕ → ℝ := fun i => ((f.coeff (n - i) : ℂ) * (α⁻¹) ^ i).re
  have hbsum : ∑ i ∈ Finset.range (n + 1), b i = 0 := by
    have h := congr_arg Complex.re hrev
    rwa [Complex.re_sum] at h
  have hb0 : 1 ≤ b 0 := by
    simp only [b, pow_zero, mul_one, Complex.intCast_re]
    exact_mod_cast hn1
  have hz_re : 0 ≤ (α⁻¹).re := by
    rw [Complex.inv_re]
    have hS : 0 < Complex.normSq α := Complex.normSq_pos.mpr hα0
    positivity
  have hz2_re : 0 ≤ (α⁻¹ ^ 2).re := by
    rw [sq, Complex.mul_re, Complex.inv_re, Complex.inv_im]
    have hS : 0 < Complex.normSq α := Complex.normSq_pos.mpr hα0
    have hkey : (α.re / Complex.normSq α) * (α.re / Complex.normSq α) -
        (-α.im / Complex.normSq α) * (-α.im / Complex.normSq α) =
        (α.re ^ 2 - α.im ^ 2) / (Complex.normSq α) ^ 2 := by
      field_simp
    rw [hkey]
    have h81 : 81 ≤ α.re ^ 2 := by nlinarith [sq_nonneg (α.re - 9), hre]
    have hpos : 0 < α.re ^ 2 - α.im ^ 2 := by linarith
    positivity
  have hb1 : 0 ≤ b 1 := by
    simp only [b, pow_one, Complex.mul_re, Complex.intCast_re, Complex.intCast_im, zero_mul,
      sub_zero]
    have hc : (0 : ℝ) ≤ f.coeff (n - 1) := by have := (hd (n - 1)).1; exact_mod_cast this
    exact mul_nonneg hc hz_re
  have hb2 : 0 ≤ b 2 := by
    simp only [b, Complex.mul_re, Complex.intCast_re, Complex.intCast_im, zero_mul, sub_zero]
    have hc : (0 : ℝ) ≤ f.coeff (n - 2) := by have := (hd (n - 2)).1; exact_mod_cast this
    exact mul_nonneg hc hz2_re
  have hb_ge : ∀ i, 3 ≤ i → -(9 : ℝ) * ((9 : ℝ)⁻¹) ^ i ≤ b i := by
    intro i _
    simp only [b, Complex.mul_re, Complex.intCast_re, Complex.intCast_im, zero_mul, sub_zero]
    have hc0 : (0 : ℝ) ≤ f.coeff (n - i) := by have := (hd (n - i)).1; exact_mod_cast this
    have hc9 : (f.coeff (n - i) : ℝ) ≤ 9 := by have := (hd (n - i)).2; exact_mod_cast this
    have h1 : -‖α⁻¹ ^ i‖ ≤ (α⁻¹ ^ i).re := by
      have h := Complex.re_le_norm (-(α⁻¹ ^ i))
      rw [Complex.neg_re, norm_neg] at h
      linarith
    have h2 : ‖α⁻¹ ^ i‖ ≤ ((9 : ℝ)⁻¹) ^ i := by
      rw [norm_pow]
      exact pow_le_pow_left₀ (norm_nonneg _) hz i
    have h3 : (f.coeff (n - i) : ℝ) * (α⁻¹ ^ i).re ≥ -(f.coeff (n - i) : ℝ) * ‖α⁻¹ ^ i‖ := by
      nlinarith
    have h4 : (f.coeff (n - i) : ℝ) * ‖α⁻¹ ^ i‖ ≤ 9 * ((9 : ℝ)⁻¹) ^ i :=
      mul_le_mul hc9 h2 (norm_nonneg _) (by norm_num)
    linarith
  rcases le_or_gt n 2 with hn2 | hn3
  · have hsub : ({0} : Finset ℕ) ⊆ Finset.range (n + 1) := by
      intro i hi
      simp only [Finset.mem_singleton] at hi
      subst hi
      simp
    have hnn : ∀ i ∈ Finset.range (n + 1), i ∉ ({0} : Finset ℕ) → 0 ≤ b i := by
      intro i hi hi0
      have hi_le : i ≤ 2 := by have := Finset.mem_range.mp hi; omega
      have hi_ne : i ≠ 0 := by simpa using hi0
      have hi1 : 1 ≤ i := by omega
      interval_cases i
      · exact hb1
      · exact hb2
    have hge : b 0 ≤ ∑ i ∈ Finset.range (n + 1), b i := by
      have h := Finset.sum_le_sum_of_subset_of_nonneg hsub hnn
      simpa using h
    linarith [hbsum, hb0]
  · have hsplit : ∑ i ∈ Finset.range (n + 1), b i =
        (∑ i ∈ Finset.range 3, b i) + ∑ i ∈ Finset.Ico 3 (n + 1), b i := by
      rw [← Finset.sum_range_add_sum_Ico b (by omega : 3 ≤ n + 1)]
    have hhead : ∑ i ∈ Finset.range 3, b i = b 0 + b 1 + b 2 := by
      have hr : Finset.range 3 = ({0, 1, 2} : Finset ℕ) := by decide
      rw [hr, Finset.sum_insert (by decide), Finset.sum_insert (by decide), Finset.sum_singleton]
      ring
    have htail : -(2 / 81 : ℝ) ≤ ∑ i ∈ Finset.Ico 3 (n + 1), b i := by
      have h1 : ∑ i ∈ Finset.Ico 3 (n + 1), -(9 : ℝ) * ((9 : ℝ)⁻¹) ^ i ≤
          ∑ i ∈ Finset.Ico 3 (n + 1), b i := by
        refine Finset.sum_le_sum fun i hi => ?_
        exact hb_ge i (Finset.mem_Ico.mp hi).1
      have h3 : ∑ i ∈ Finset.Ico 3 (n + 1), -(9 : ℝ) * ((9 : ℝ)⁻¹) ^ i =
          -(∑ i ∈ Finset.Ico 3 (n + 1), (9 : ℝ) * ((9 : ℝ)⁻¹) ^ i) := by
        rw [← Finset.sum_neg_distrib]
        refine Finset.sum_congr rfl fun i _ => by ring
      have h2 := tail_bound n
      linarith
    linarith [hbsum, hsplit, hhead, htail, hb0, hb1, hb2]

/-- If a nonempty multiset has a product of images of norm at most `1`, then one of the images
has norm at most `1`. -/
lemma exists_le_one_of_norm_prod (m : Multiset ℂ) (hm : m ≠ 0) (g : ℂ → ℂ)
    (h : ‖(m.map g).prod‖ ≤ 1) : ∃ a ∈ m, ‖g a‖ ≤ 1 := by
  induction m using Multiset.induction_on with
  | empty => exact absurd rfl hm
  | cons a s ih =>
    simp only [Multiset.map_cons, Multiset.prod_cons, norm_mul] at h
    by_cases ha : ‖g a‖ ≤ 1
    · exact ⟨a, Multiset.mem_cons_self a s, ha⟩
    · have hapos : 1 < ‖g a‖ := not_le.mp ha
      rcases eq_or_ne s 0 with rfl | hs
      · simp at h
        linarith
      · have h2 : ‖(s.map g).prod‖ ≤ 1 := by
          have hpos : 0 < ‖g a‖ := by linarith
          nlinarith
        obtain ⟨b, hb, hb2⟩ := ih hs h2
        exact ⟨b, Multiset.mem_cons_of_mem hb, hb2⟩

/-- If `g ∣ f` and `g.eval 10 = ±1`, then `g` is a unit. -/
lemma divisor_unit (f g : ℤ[X]) (hd : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf : f ≠ 0)
    (hgf : g ∣ f) (hg : g.eval 10 = 1 ∨ g.eval 10 = -1) : IsUnit g := by
  by_contra hgu
  have hg0 : g ≠ 0 := by
    intro h
    rw [h] at hg
    simp at hg
  have hdeg : 0 < g.natDegree := by
    by_contra h0
    have h0' : g.natDegree = 0 := Nat.le_zero.mp (not_lt.mp h0)
    have hC : g = C (g.coeff 0) := Polynomial.eq_C_of_natDegree_eq_zero h0'
    rw [hC, Polynomial.eval_C] at hg
    rcases hg with h | h
    · exact hgu (by rw [hC, h]; exact Polynomial.isUnit_C.mpr isUnit_one)
    · exact hgu (by rw [hC, h]; exact Polynomial.isUnit_C.mpr isUnit_neg_one)
  let G : ℂ[X] := g.map (algebraMap ℤ ℂ)
  have hinj : Function.Injective (algebraMap ℤ ℂ) := Int.cast_injective
  have hG0 : G ≠ 0 := by
    intro h
    have h' : g.map (algebraMap ℤ ℂ) = (0 : ℤ[X]).map (algebraMap ℤ ℂ) := by
      rw [Polynomial.map_zero]
      exact h
    exact hg0 (Polynomial.map_injective (algebraMap ℤ ℂ) hinj h')
  have hGdeg_eq : G.natDegree = g.natDegree := Polynomial.natDegree_map_eq_of_injective hinj g
  have hGdeg : 0 < G.natDegree := by omega
  have hGsplits : G.Splits := IsAlgClosed.splits G
  have hGeval : ‖G.eval 10‖ = 1 := by
    have h : G.eval (10 : ℂ) = algebraMap ℤ ℂ (g.eval (10 : ℤ)) := by
      rw [Polynomial.eval_map_algebraMap]
      exact Polynomial.aeval_algebraMap_apply_eq_algebraMap_eval 10 g
    rw [h]
    rcases hg with h | h <;> simp [h]
  have hlc_eq : G.leadingCoeff = ((g.leadingCoeff : ℤ) : ℂ) := by
    rw [Polynomial.leadingCoeff, Polynomial.leadingCoeff, hGdeg_eq, Polynomial.coeff_map]
    rfl
  have hlc : 1 ≤ ‖G.leadingCoeff‖ := by
    rw [hlc_eq, Complex.norm_intCast]
    have hne : g.leadingCoeff ≠ 0 := Polynomial.leadingCoeff_ne_zero.mpr hg0
    exact_mod_cast Int.one_le_abs hne
  have hprodnorm : ‖(G.roots.map fun a => (10 : ℂ) - a).prod‖ ≤ 1 := by
    have h := hGeval
    rw [hGsplits.eval_eq_prod_roots, norm_mul] at h
    nlinarith
  have hroots_ne : G.roots ≠ 0 := by
    obtain ⟨β, hβ⟩ := Complex.exists_root
      (by rw [Polynomial.degree_eq_natDegree hG0]; exact_mod_cast hGdeg)
    intro h0
    have hmem : β ∈ G.roots := (Polynomial.mem_roots hG0).mpr hβ
    rw [h0] at hmem
    simp at hmem
  obtain ⟨a, ha, ha1⟩ := exists_le_one_of_norm_prod G.roots hroots_ne _ hprodnorm
  have hGa : G.eval a = 0 := (Polynomial.isRoot_of_mem_roots ha).eq_zero
  have hfa : (f.map (algebraMap ℤ ℂ)).eval a = 0 := by
    obtain ⟨h, hh⟩ := hgf
    rw [hh, Polynomial.map_mul, Polynomial.eval_mul, hGa, zero_mul]
  have hlt := no_root_in_disk f hd hf a hfa
  linarith

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have hf0 : f ≠ 0 := by
    intro h
    rw [h, Polynomial.eval_zero] at hp
    exact not_prime_zero hp
  refine ⟨fun hu => hp.not_isUnit (hu.map (Polynomial.evalRingHom 10)), ?_⟩
  intro g h hgh
  have hdv : f.eval 10 ∣ g.eval 10 * h.eval 10 := by
    rw [← Polynomial.eval_mul, ← hgh]
  rcases hp.dvd_or_dvd hdv with ⟨c, hc⟩ | ⟨c, hc⟩
  · right
    have hev : f.eval 10 = g.eval 10 * h.eval 10 := by
      rw [hgh, Polynomial.eval_mul]
    have h1 : h.eval 10 * c = 1 := by
      have h2 : f.eval 10 * (c * h.eval 10) = f.eval 10 * 1 := by
        calc f.eval 10 * (c * h.eval 10)
            = (f.eval 10 * c) * h.eval 10 := by ring
          _ = g.eval 10 * h.eval 10 := by rw [hc]
          _ = f.eval 10 * 1 := by rw [← hev, mul_one]
      have h3 : c * h.eval 10 = 1 := mul_left_cancel₀ hp.ne_zero h2
      rw [mul_comm]
      exact h3
    have hu : IsUnit (h.eval 10) := IsUnit.of_mul_eq_one c h1
    rw [Int.isUnit_iff] at hu
    have hhdvd : h ∣ f := ⟨g, by rw [hgh, mul_comm]⟩
    rcases hu with hh | hh
    · exact divisor_unit f h hdigit hf0 hhdvd (Or.inl hh)
    · exact divisor_unit f h hdigit hf0 hhdvd (Or.inr hh)
  · left
    have hev : f.eval 10 = g.eval 10 * h.eval 10 := by
      rw [hgh, Polynomial.eval_mul]
    have h1 : g.eval 10 * c = 1 := by
      have h2 : f.eval 10 * (g.eval 10 * c) = f.eval 10 * 1 := by
        calc f.eval 10 * (g.eval 10 * c)
            = g.eval 10 * (f.eval 10 * c) := by ring
          _ = g.eval 10 * h.eval 10 := by rw [hc]
          _ = f.eval 10 * 1 := by rw [← hev, mul_one]
      exact mul_left_cancel₀ hp.ne_zero h2
    have hu : IsUnit (g.eval 10) := IsUnit.of_mul_eq_one c h1
    rw [Int.isUnit_iff] at hu
    have hgdvd : g ∣ f := ⟨h, hgh⟩
    rcases hu with hh | hh
    · exact divisor_unit f g hdigit hf0 hgdvd (Or.inl hh)
    · exact divisor_unit f g hdigit hf0 hgdvd (Or.inr hh)

#print axioms problem3
