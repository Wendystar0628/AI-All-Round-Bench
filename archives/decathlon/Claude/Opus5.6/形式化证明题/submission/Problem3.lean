import Mathlib.Tactic
import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.RingTheory.Polynomial.Content
import Mathlib.RingTheory.Int.Basic
import Mathlib.RingTheory.PrincipalIdealDomain


namespace P3
open Polynomial Finset

lemma root_far (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hn : 1 ≤ f.natDegree)
    (z : ℂ) (hz : f.eval₂ (Int.castRingHom ℂ) z = 0) : 1 < ‖10 - z‖ := by
  by_contra hcon
  push Not at hcon
  obtain ⟨m, hm⟩ : ∃ m, f.natDegree = m + 1 := ⟨f.natDegree - 1, by omega⟩
  have hre : 9 ≤ z.re := by
    have h1 := (Complex.abs_re_le_norm (10 - z)).trans hcon
    have h2 := (abs_le.1 h1).2
    have : (10 - z).re = 10 - z.re := by simp
    rw [this] at h2; linarith
  have hnorm : 9 ≤ ‖z‖ := hre.trans (Complex.re_le_norm z)
  rw [eval₂_eq_sum_range, hm, Finset.sum_range_succ, Finset.sum_range_succ] at hz
  simp only [eq_intCast] at hz
  set S : ℂ := ∑ i ∈ range m, (f.coeff i : ℂ) * z ^ i
  have hS : ‖S‖ ≤ 9 * ∑ i ∈ range m, ‖z‖ ^ i := by
    rw [Finset.mul_sum]
    refine (norm_sum_le _ _).trans (Finset.sum_le_sum fun i _ => ?_)
    rw [norm_mul, norm_pow, Complex.norm_intCast]
    have h0 : (0:ℝ) ≤ f.coeff i := by exact_mod_cast (hdigit i).1
    have h9 : (f.coeff i : ℝ) ≤ 9 := by exact_mod_cast (hdigit i).2
    rw [abs_of_nonneg h0]
    exact mul_le_mul_of_nonneg_right h9 (by positivity)
  have hgeom : (∑ i ∈ range m, ‖z‖ ^ i) * (‖z‖ - 1) = ‖z‖ ^ m - 1 := geom_sum_mul _ _
  have hlead : 1 ≤ f.coeff (m + 1) := by
    have h1 : f.coeff (m + 1) ≠ 0 := by
      rw [← hm, coeff_natDegree, leadingCoeff_ne_zero]
      rintro rfl; simp at hm
    have := (hdigit (m + 1)).1
    omega
  have hfac : ((f.coeff (m + 1) : ℂ) * z + f.coeff m) * z ^ m = - S := by
    linear_combination hz
  have h1 : 9 ≤ ‖(f.coeff (m + 1) : ℂ) * z + f.coeff m‖ := by
    refine le_trans ?_ (Complex.re_le_norm _)
    have e : ((f.coeff (m + 1) : ℂ) * z + f.coeff m).re = f.coeff (m + 1) * z.re + f.coeff m := by
      simp
    rw [e]
    have h0 : (0:ℝ) ≤ f.coeff m := by exact_mod_cast (hdigit m).1
    have h2 : (1:ℝ) ≤ f.coeff (m + 1) := by exact_mod_cast hlead
    nlinarith
  have h2 : 9 * ‖z‖ ^ m ≤ ‖S‖ := by
    rw [← norm_neg S, ← hfac, norm_mul, norm_pow]
    exact mul_le_mul_of_nonneg_right h1 (by positivity)
  have h3 : 0 < ‖z‖ ^ m := by positivity
  have h4 : 0 ≤ ∑ i ∈ range m, ‖z‖ ^ i := by positivity
  nlinarith

lemma prod_gt (s : Multiset ℂ) (h : ∀ z ∈ s, 1 < ‖10 - z‖) :
    1 ≤ ‖(s.map (fun z => 10 - z)).prod‖ ∧ (s ≠ 0 → 1 < ‖(s.map (fun z => 10 - z)).prod‖) := by
  induction s using Multiset.induction_on with
  | empty => simp
  | cons a s ih =>
    have h1 := (ih (fun z hz => h z (Multiset.mem_cons_of_mem hz))).1
    have h2 := h a (Multiset.mem_cons_self a s)
    have : 1 < ‖(((a ::ₘ s)).map (fun z => 10 - z)).prod‖ := by
      rw [Multiset.map_cons, Multiset.prod_cons, norm_mul]
      nlinarith
    exact ⟨this.le, fun _ => this⟩

lemma unit_of (f g h : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hn : 1 ≤ f.natDegree)
    (hf : f = g * h) (hg : IsUnit (g.eval 10)) : IsUnit g := by
  have hf0 : f ≠ 0 := by rintro rfl; simp at hn
  have hg0 : g ≠ 0 := by rintro rfl; simp at hf; exact hf0 hf
  by_cases hd : g.natDegree = 0
  · obtain ⟨c, hc⟩ := natDegree_eq_zero.1 hd
    rw [← hc] at hg ⊢
    rw [eval_C] at hg
    exact hg.map C
  · exfalso
    set G : ℂ[X] := g.map (Int.castRingHom ℂ) with hG
    have hinj : Function.Injective (Int.castRingHom ℂ) := Int.cast_injective
    have hGd : G.natDegree = g.natDegree := natDegree_map_eq_of_injective hinj g
    have hroots : ∀ z ∈ G.roots, 1 < ‖10 - z‖ := by
      intro z hz
      apply root_far f hdigit hn
      have h1 : G.eval z = 0 := (mem_roots'.1 hz).2
      rw [hG, eval_map] at h1
      rw [hf, eval₂_mul, h1, zero_mul]
    have hsp : G.Splits := IsAlgClosed.splits G
    have hne : G.roots ≠ 0 := by
      intro h0
      have := hsp.natDegree_eq_card_roots
      rw [h0, Multiset.card_zero, hGd] at this
      exact hd this
    have h1 := (prod_gt G.roots hroots).2 hne
    have h2 : G.eval 10 = G.leadingCoeff * (G.roots.map (fun z => 10 - z)).prod :=
      hsp.eval_eq_prod_roots 10
    have h3 : G.eval 10 = ((g.eval 10 : ℤ) : ℂ) := by
      have := eval_intCast_map (Int.castRingHom ℂ) g 10
      simpa using this
    have h4 : 1 ≤ ‖G.leadingCoeff‖ := by
      rw [hG, leadingCoeff_map_of_injective hinj, eq_intCast, Complex.norm_intCast]
      exact_mod_cast Int.one_le_abs (leadingCoeff_ne_zero.2 hg0)
    have h5 : ‖G.eval 10‖ = 1 := by
      rw [h3, Complex.norm_intCast]
      exact_mod_cast Int.isUnit_iff_abs_eq.1 hg
    rw [h2, norm_mul] at h5
    nlinarith

end P3

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  by_cases hd : f.natDegree = 0
  · obtain ⟨c, hc⟩ := natDegree_eq_zero.1 hd
    rw [← hc] at hp ⊢
    rw [eval_C] at hp
    exact (prime_C_iff.2 hp).irreducible
  · have hn : 1 ≤ f.natDegree := by omega
    refine ⟨fun hu => hp.not_unit (hu.map (evalRingHom 10)), fun g h hf => ?_⟩
    have h1 : f.eval 10 = g.eval 10 * h.eval 10 := by rw [hf, eval_mul]
    rcases hp.irreducible.isUnit_or_isUnit h1 with hu | hu
    · exact Or.inl (P3.unit_of f g h hdigit hn hf hu)
    · exact Or.inr (P3.unit_of f h g hdigit hn (by rw [hf, mul_comm]) hu)

#print axioms problem3
