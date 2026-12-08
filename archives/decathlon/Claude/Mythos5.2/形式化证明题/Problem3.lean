import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Algebra.Polynomial.Splits
import Mathlib.FieldTheory.IsAlgClosed.Basic
import Mathlib.Tactic

open Polynomial

lemma p3_geom_lt (r : ℝ) (hr : 2 ≤ r) (m : ℕ) : ∑ i ∈ Finset.range m, r ^ i < r ^ m := by
  induction m with
  | zero => simp
  | succ m ih =>
    rw [Finset.sum_range_succ, pow_succ]
    have : 0 < r ^ m := by positivity
    nlinarith

lemma p3_root_far (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf0 : f ≠ 0)
    (z : ℂ) (hz : (f.map (Int.castRingHom ℂ)).eval z = 0) : 1 < ‖10 - z‖ := by
  by_contra hcon
  push_neg at hcon
  have hre : 9 ≤ z.re := by
    have h1 : (10 - z).re ≤ ‖10 - z‖ := Complex.re_le_norm _
    have h2 : (10 - z).re = 10 - z.re := by simp
    rw [h2] at h1
    linarith
  have hnorm : 9 ≤ ‖z‖ := le_trans hre (Complex.re_le_norm z)
  rw [eval_map, eval₂_eq_sum_range] at hz
  rcases Nat.eq_zero_or_pos f.natDegree with h0 | hpos
  · rw [h0] at hz
    simp only [zero_add, Finset.sum_range_one, pow_zero, mul_one, eq_intCast] at hz
    have h1 : f.coeff 0 = 0 := by exact_mod_cast hz
    apply hf0
    rw [eq_C_of_natDegree_eq_zero h0, h1, C_0]
  · obtain ⟨m, hm⟩ : ∃ m, f.natDegree = m + 1 := ⟨f.natDegree - 1, by omega⟩
    rw [hm, Finset.sum_range_succ, Finset.sum_range_succ] at hz
    have hlead : 1 ≤ f.coeff (m + 1) := by
      have h1 : f.coeff (m + 1) ≠ 0 := by
        rw [← hm]; exact leadingCoeff_ne_zero.mpr hf0
      have := (hdigit (m + 1)).1
      omega
    set r := ‖z‖ with hr
    have hr0 : 0 ≤ r := norm_nonneg z
    have hA : 9 * r ^ m ≤ ‖(Int.castRingHom ℂ (f.coeff m)) * z ^ m +
        (Int.castRingHom ℂ (f.coeff (m + 1))) * z ^ (m + 1)‖ := by
      have e : (Int.castRingHom ℂ (f.coeff m)) * z ^ m +
          (Int.castRingHom ℂ (f.coeff (m + 1))) * z ^ (m + 1) =
          z ^ m * ((f.coeff m : ℂ) + (f.coeff (m + 1) : ℂ) * z) := by
        simp only [eq_intCast]; ring
      rw [e, norm_mul, norm_pow]
      have h2 : (9 : ℝ) ≤ ‖(f.coeff m : ℂ) + (f.coeff (m + 1) : ℂ) * z‖ := by
        refine le_trans ?_ (Complex.re_le_norm _)
        have h5 : ((f.coeff m : ℂ) + (f.coeff (m + 1) : ℂ) * z).re =
            (f.coeff m : ℝ) + (f.coeff (m + 1) : ℝ) * z.re := by
          simp
        rw [h5]
        have h3 : (0 : ℝ) ≤ (f.coeff m : ℝ) := by exact_mod_cast (hdigit m).1
        have h4 : (1 : ℝ) ≤ (f.coeff (m + 1) : ℝ) := by exact_mod_cast hlead
        nlinarith
      rw [mul_comm]
      exact mul_le_mul_of_nonneg_left h2 (by positivity)
    have hB : ‖∑ i ∈ Finset.range m, (Int.castRingHom ℂ (f.coeff i)) * z ^ i‖ < 9 * r ^ m := by
      calc ‖∑ i ∈ Finset.range m, (Int.castRingHom ℂ (f.coeff i)) * z ^ i‖
          ≤ ∑ i ∈ Finset.range m, ‖(Int.castRingHom ℂ (f.coeff i)) * z ^ i‖ := norm_sum_le _ _
        _ ≤ ∑ i ∈ Finset.range m, 9 * r ^ i := by
            apply Finset.sum_le_sum
            intro i _
            rw [norm_mul, norm_pow]
            apply mul_le_mul_of_nonneg_right _ (by positivity)
            rw [eq_intCast, Complex.norm_intCast]
            have h3 : (0 : ℝ) ≤ (f.coeff i : ℝ) := by exact_mod_cast (hdigit i).1
            have h4 : (f.coeff i : ℝ) ≤ 9 := by exact_mod_cast (hdigit i).2
            rw [abs_of_nonneg h3]
            exact h4
        _ = 9 * ∑ i ∈ Finset.range m, r ^ i := by rw [Finset.mul_sum]
        _ < 9 * r ^ m := by
            have := p3_geom_lt r (by linarith) m
            linarith
    have hC : ∑ i ∈ Finset.range m, (Int.castRingHom ℂ (f.coeff i)) * z ^ i =
        -((Int.castRingHom ℂ (f.coeff m)) * z ^ m +
        (Int.castRingHom ℂ (f.coeff (m + 1))) * z ^ (m + 1)) := by
      linear_combination hz
    rw [hC, norm_neg] at hB
    linarith

lemma p3_prod_gt (s : Multiset ℂ) (hs : ∀ a ∈ s, 1 < ‖(10 : ℂ) - a‖) :
    1 ≤ ‖(s.map (fun a => (10 : ℂ) - a)).prod‖ ∧
      (s ≠ 0 → 1 < ‖(s.map (fun a => (10 : ℂ) - a)).prod‖) := by
  induction s using Multiset.induction_on with
  | empty => simp
  | cons a t ih =>
    have h1 := hs a (Multiset.mem_cons_self a t)
    have h2 := (ih fun b hb => hs b (Multiset.mem_cons_of_mem hb)).1
    have h3 : 1 < ‖(10 : ℂ) - a‖ * ‖(t.map (fun a => (10 : ℂ) - a)).prod‖ := by nlinarith
    rw [Multiset.map_cons, Multiset.prod_cons, norm_mul]
    exact ⟨h3.le, fun _ => h3⟩

lemma p3_key (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf0 : f ≠ 0)
    (g : ℤ[X]) (hg : g ∣ f) (hu : IsUnit (g.eval 10)) : IsUnit g := by
  have hg0 : g ≠ 0 := by
    rintro rfl
    exact hf0 (zero_dvd_iff.mp hg)
  set G : ℂ[X] := g.map (Int.castRingHom ℂ) with hG
  have hinj : Function.Injective (Int.castRingHom ℂ) := Int.cast_injective
  have hG0 : G ≠ 0 := (Polynomial.map_ne_zero_iff hinj).mpr hg0
  have hsplit : G.Splits := IsAlgClosed.splits G
  have heval : G.eval 10 = ((g.eval 10 : ℤ) : ℂ) := by
    have := eval_intCast_map (Int.castRingHom ℂ) g 10
    simpa using this
  have hnorm1 : ‖G.eval 10‖ = 1 := by
    rw [heval, Complex.norm_intCast]
    rcases Int.isUnit_iff.mp hu with h | h <;> rw [h] <;> simp
  have hroots : ∀ a ∈ G.roots, 1 < ‖(10 : ℂ) - a‖ := by
    intro a ha
    have ha0 : G.eval a = 0 := (mem_roots hG0).mp ha
    apply p3_root_far f hdigit hf0 a
    obtain ⟨k, hk⟩ := hg
    rw [hk, Polynomial.map_mul, eval_mul]
    rw [← hG, ha0, zero_mul]
  have hprod := p3_prod_gt G.roots hroots
  have hlc : 1 ≤ ‖G.leadingCoeff‖ := by
    rw [hG, leadingCoeff_map_of_injective hinj]
    rw [eq_intCast, Complex.norm_intCast]
    have h1 : g.leadingCoeff ≠ 0 := leadingCoeff_ne_zero.mpr hg0
    have h2 : (1 : ℤ) ≤ |g.leadingCoeff| := Int.one_le_abs h1
    exact_mod_cast h2
  have hev := hsplit.eval_eq_prod_roots 10
  have hdeg0 : g.natDegree = 0 := by
    by_contra hd
    have hcard : G.roots ≠ 0 := by
      intro h0
      have h1 := hsplit.natDegree_eq_card_roots
      rw [h0, Multiset.card_zero, hG, natDegree_map_eq_of_injective hinj] at h1
      exact hd h1
    have h2 := hprod.2 hcard
    rw [hev, norm_mul] at hnorm1
    nlinarith
  rw [eq_C_of_natDegree_eq_zero hdeg0] at hu ⊢
  rw [eval_C] at hu
  exact isUnit_C.mpr hu

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have hf0 : f ≠ 0 := by
    rintro rfl
    rw [eval_zero] at hp
    exact hp.ne_zero rfl
  rw [irreducible_iff]
  constructor
  · intro hu
    have : IsUnit (f.eval 10) := hu.map (evalRingHom (10 : ℤ))
    exact hp.not_unit this
  · intro a b hab
    have hmul : f.eval 10 = a.eval 10 * b.eval 10 := by rw [hab, eval_mul]
    rcases hp.irreducible.isUnit_or_isUnit hmul with h | h
    · left
      exact p3_key f hdigit hf0 a ⟨b, hab⟩ h
    · right
      exact p3_key f hdigit hf0 b ⟨a, by rw [hab, mul_comm]⟩ h

