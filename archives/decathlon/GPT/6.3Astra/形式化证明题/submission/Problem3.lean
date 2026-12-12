import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Tactic

open Polynomial Finset

private lemma far (f : ℤ[X]) (hd : ∀ i, 0 ≤ f.coeff i ∧ f.coeff i ≤ 9)
    (hf : f ≠ 0) (z : ℂ) (hz : (f.map (Int.castRingHom ℂ)).eval z = 0) :
    1 < ‖10-z‖ := by
  by_contra! h
  have rz := (Complex.re_le_norm (10-z)).trans h
  norm_num at rz
  have zr : 9 ≤ z.re := by linarith
  have zn := zr.trans (Complex.re_le_norm z)
  let T (k : ℕ) := ∑ i ∈ range k, (f.coeff i : ℂ) * z^i
  have bd (k) : ‖T k‖ ≤ 2 * ‖z‖^k := by
    induction k with
    | zero => simp [T]
    | succ k ih =>
      unfold T at *
      rw [sum_range_succ]
      apply (norm_add_le _ _).trans
      rw [norm_mul, Complex.norm_intCast, norm_pow, pow_succ]
      have ci : |(f.coeff k : ℝ)| ≤ 9 := by
        exact_mod_cast (show |f.coeff k| ≤ 9 by rw [abs_of_nonneg (hd k).1]; exact (hd k).2)
      nlinarith [mul_le_mul_of_nonneg_right ci (pow_nonneg (norm_nonneg z) k),
        mul_le_mul_of_nonneg_left zn (pow_nonneg (norm_nonneg z) k),
        pow_nonneg (norm_nonneg z) k]
  rw [eval_eq_sum_range, natDegree_map_eq_of_injective (Int.cast_injective (α := ℂ))] at hz
  simp only [coeff_map, Int.coe_castRingHom] at hz
  have ld : (1 : ℝ) ≤ (f.coeff f.natDegree : ℝ) := by
    have ne : f.coeff f.natDegree ≠ 0 := leadingCoeff_ne_zero.mpr hf
    exact_mod_cast (show 1 ≤ f.coeff f.natDegree by have := (hd f.natDegree).1; omega)
  cases e : f.natDegree with
  | zero =>
    rw [e] at hz ld
    simp at hz
    norm_num [hz] at ld
  | succ k =>
    rw [e] at hz ld
    rw [sum_range_succ, sum_range_succ] at hz
    let w : ℂ := (f.coeff k : ℂ) + (f.coeff (k+1) : ℂ)*z
    have eq : T k = -(w * z^k) := by
      unfold T w
      rw [pow_succ] at hz
      linear_combination hz
    have low : 9 ≤ ‖w‖ := by
      apply le_trans _ (Complex.re_le_norm _)
      simp [w]
      have nn : (0 : ℝ) ≤ f.coeff k := by exact_mod_cast (hd k).1
      nlinarith
    have b := bd k
    rw [eq, norm_neg, norm_mul, norm_pow] at b
    have : 0 < ‖z‖ := by linarith
    exact (not_lt.mpr b) (mul_lt_mul_of_pos_right (by linarith) (pow_pos this k))

private lemma prodFar (s : Multiset ℂ) (h : ∀ z ∈ s, 1 < ‖10-z‖) :
    1 ≤ ‖(s.map (fun z => 10-z)).prod‖ ∧
    (s.card ≠ 0 → 1 < ‖(s.map (fun z => 10-z)).prod‖) := by
  induction s using Multiset.induction_on with
  | empty => simp
  | cons a s ih =>
    rw [Multiset.map_cons, Multiset.prod_cons, norm_mul]
    have l := one_lt_mul_of_lt_of_le (h a (by simp)) (ih (fun z hz => h z (by simp [hz]))).1
    exact ⟨l.le,fun _ => l⟩

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have fn : f ≠ 0 := by intro h; apply hp.ne_zero; simp [h]
  have unit (g : ℤ[X]) (hg : g ∣ f) (he : IsUnit (g.eval 10)) : IsUnit g := by
    let φ := Int.castRingHom ℂ
    have inj : Function.Injective φ := Int.cast_injective
    have gn : g ≠ 0 := ne_zero_of_dvd_ne_zero fn hg
    have dg : g.natDegree = 0 := by
      by_contra nd
      have sp := IsAlgClosed.splits (g.map φ)
      have lt := (prodFar (g.map φ).roots (by
        intro z hz
        apply far f hdigit fn
        obtain ⟨q,hq⟩ := hg
        have ne : g.map φ ≠ 0 := by
          intro h
          apply nd
          rw [← natDegree_map_eq_of_injective inj g, h, natDegree_zero]
        have e : (g.map φ).eval z = 0 := (mem_roots ne).mp hz
        rw [hq, Polynomial.map_mul, eval_mul]
        exact mul_eq_zero_of_left e _
        )).2 (by rwa [← sp.natDegree_eq_card_roots, natDegree_map_eq_of_injective inj])
      have lc : 1 ≤ ‖(g.map φ).leadingCoeff‖ := by
        rw [leadingCoeff_map_of_injective inj]
        change 1 ≤ ‖(g.leadingCoeff : ℂ)‖
        rw [Complex.norm_intCast]
        exact_mod_cast Int.one_le_abs (leadingCoeff_ne_zero.mpr gn)
      have eq : ‖(g.map φ).eval (φ 10)‖ = 1 := by
        rw [eval_map_apply]
        rcases Int.isUnit_iff.mp he with h|h <;> simp [h]
      rw [map_ofNat, sp.eval_eq_prod_roots, norm_mul] at eq
      exact (one_lt_mul_of_le_of_lt lc lt).ne eq.symm
    rw [eq_C_of_natDegree_eq_zero dg] at he ⊢
    rw [eval_C] at he
    exact he.map C
  refine ⟨fun h => hp.not_unit (h.map (evalRingHom 10)), ?_⟩
  intro g q eq
  rcases hp.irreducible.isUnit_or_isUnit (show f.eval 10 = g.eval 10 * q.eval 10 by
    rw [eq, eval_mul]) with h|h
  · exact Or.inl (unit g (by rw [eq]; exact dvd_mul_right _ _) h)
  · exact Or.inr (unit q (by rw [eq]; exact dvd_mul_left _ _) h)

#print axioms problem3