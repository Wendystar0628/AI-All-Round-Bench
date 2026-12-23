import Mathlib.Tactic
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Algebra.Polynomial.Splits
import Mathlib.Algebra.Polynomial.Derivative
import Mathlib.RingTheory.Polynomial.Vieta
import Mathlib.RingTheory.MvPolynomial.Symmetric.NewtonIdentities
import Mathlib.FieldTheory.ChevalleyWarning
import Mathlib.Combinatorics.Additive.ErdosGinzburgZiv
import Mathlib.LinearAlgebra.Lagrange
open Finset Polynomial

namespace P2

variable {p : ℕ} [Fact p.Prime]

lemma not_dvd_factorial (k : ℕ) (hk : k < p) : ¬ p ∣ k.factorial := by
  have hp := (Fact.out : p.Prime)
  induction k with
  | zero => simpa using hp.one_lt.ne'
  | succ k ih =>
    rw [Nat.factorial_succ, hp.dvd_mul]
    rintro (h | h)
    · exact absurd (Nat.le_of_dvd (Nat.succ_pos k) h) (by omega)
    · exact ih (by omega) h

lemma sum_pow_top : ∑ x : ZMod p, x ^ (p - 1) = -1 := by
  have hp := (Fact.out : p.Prime)
  have h0 : p - 1 ≠ 0 := by have := hp.two_le; omega
  have : ∀ x : ZMod p, x ^ (p - 1) = 1 - (if x = 0 then 1 else 0) := by
    intro x
    split_ifs with h
    · rw [h, zero_pow h0]; ring
    · rw [ZMod.pow_card_sub_one_eq_one h]; ring
  rw [Finset.sum_congr rfl (fun x _ => this x)]
  simp

lemma sum_eval (G : (ZMod p)[X]) (hG : G.natDegree ≤ p - 1) :
    ∑ x : ZMod p, G.eval x = - G.coeff (p - 1) := by
  simp_rw [Polynomial.eval_eq_sum_range' (Nat.lt_succ_of_le hG)]
  rw [Finset.sum_comm, Finset.sum_range_succ, Finset.sum_eq_zero, zero_add, ← Finset.mul_sum,
    sum_pow_top, mul_neg_one]
  intro i hi
  rw [← Finset.mul_sum, FiniteField.sum_pow_lt_card_sub_one, mul_zero]
  rw [ZMod.card]; exact Finset.mem_range.1 hi

lemma key (f : ZMod p → ZMod p) (E : Finset (ZMod p)) (s : ℕ) (hs : s < p - 1)
    (hE : s ≤ E.card) (hinj : ∀ m ∈ E, Function.Injective (fun x => f x - m * x))
    (i j : ℕ) (hij : i + j ≤ s) : ∑ x : ZMod p, x ^ i * f x ^ j = 0 := by
  have hp := (Fact.out : p.Prime)
  obtain ⟨k, hk⟩ : ∃ k, k = i + j := ⟨_, rfl⟩
  rcases Nat.eq_zero_or_pos k with h0 | hkpos
  · have hi : i = 0 := by omega
    have hj : j = 0 := by omega
    simp [hi, hj]
  let c : ℕ → ZMod p := fun l => ∑ x : ZMod p, (-x) ^ l * f x ^ (k - l) * (k.choose l : ZMod p)
  let P : (ZMod p)[X] := ∑ l ∈ range k, C (c l) * X ^ l
  have hck : c k = 0 := by
    simp only [c, Nat.sub_self, pow_zero, mul_one, Nat.choose_self, Nat.cast_one]
    rw [Finset.sum_congr rfl (fun x _ => neg_pow x k)]
    rw [← Finset.mul_sum, FiniteField.sum_pow_lt_card_sub_one, mul_zero]
    rw [ZMod.card]; omega
  have hev : ∀ m, P.eval m = ∑ x : ZMod p, (f x - m * x) ^ k := by
    intro m
    have h1 : P.eval m = ∑ l ∈ range (k + 1), c l * m ^ l := by
      rw [Finset.sum_range_succ, hck, zero_mul, add_zero]
      simp [P, eval_finset_sum]
    rw [h1]
    simp only [c, Finset.sum_mul]
    rw [Finset.sum_comm]
    refine Finset.sum_congr rfl fun x _ => ?_
    rw [show f x - m * x = (-x) * m + f x by ring, add_pow]
    refine Finset.sum_congr rfl fun l _ => ?_
    rw [mul_pow]; ring
  have hroot : ∀ m ∈ E, P.eval m = 0 := by
    intro m hm
    rw [hev]
    have hb : Function.Bijective (fun x => f x - m * x) := Finite.injective_iff_bijective.1 (hinj m hm)
    rw [hb.sum_comp (fun y => y ^ k), FiniteField.sum_pow_lt_card_sub_one]
    rw [ZMod.card]; omega
  have hdeg : P.degree < k := by
    refine lt_of_le_of_lt (degree_sum_le _ _) ?_
    rw [Finset.sup_lt_iff (by exact WithBot.bot_lt_coe k)]
    intro l hl
    exact lt_of_le_of_lt (degree_C_mul_X_pow_le _ _) (by exact_mod_cast Finset.mem_range.1 hl)
  have hP : P = 0 := by
    apply Polynomial.eq_zero_of_degree_lt_of_eval_finset_eq_zero E _ hroot
    exact hdeg.trans_le (by exact_mod_cast (by omega : k ≤ E.card))
  have hci : c i = 0 := by
    rcases eq_or_lt_of_le (by omega : i ≤ k) with h | h
    · rw [h]; exact hck
    · have := congrArg (fun Q => Polynomial.coeff Q i) hP
      simpa [P, finset_sum_coeff, coeff_C_mul, coeff_X_pow, h] using this
  have hch : (k.choose i : ZMod p) ≠ 0 := by
    rw [Ne, ZMod.natCast_eq_zero_iff]
    intro hd
    have hf : p ∣ k.factorial :=
      hd.trans ⟨i.factorial * (k - i).factorial, by
        rw [← mul_assoc, Nat.choose_mul_factorial_mul_factorial (by omega : i ≤ k)]⟩
    exact not_dvd_factorial k (by omega) hf
  have hkj : k - i = j := by omega
  simp only [c, hkj] at hci
  rw [← Finset.sum_mul, mul_eq_zero, or_iff_left hch] at hci
  rw [Finset.sum_congr rfl (fun x _ => by rw [neg_pow x i, mul_assoc])] at hci
  rw [← Finset.mul_sum, mul_eq_zero, or_iff_right (pow_ne_zero _ (neg_ne_zero.2 one_ne_zero))] at hci
  exact hci

end P2

theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  have hpp := (Fact.out : p.Prime)
  by_contra hcon
  push Not at hcon
  set D : Set (ZMod p) := {m : ZMod p | ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} with hD
  obtain ⟨s, hs⟩ : ∃ s, p = 2 * s + 1 := hpp.odd_of_ne_two (by omega)
  have hcard : D.toFinset.card = D.ncard := (Set.ncard_eq_toFinset_card' D).symm
  have hE : s ≤ (D.toFinsetᶜ).card := by
    rw [Finset.card_compl, ZMod.card, hcard]; omega
  have hkey := P2.key f (D.toFinsetᶜ) s (by omega) hE (by
    intro m hm x y hxy
    by_contra hne
    rw [Finset.mem_compl, Set.mem_toFinset] at hm
    apply hm
    refine ⟨x, y, hne, ?_⟩
    simp only at hxy
    linear_combination hxy)
  let F : (ZMod p)[X] := Lagrange.interpolate Finset.univ id f
  have hFe : ∀ x, F.eval x = f x := fun x =>
    Lagrange.eval_interpolate_at_node (v := id) f (Function.injective_id.injOn) (Finset.mem_univ x)
  have hFd : F.natDegree ≤ p - 1 := by
    have h := Lagrange.degree_interpolate_lt (s := (Finset.univ : Finset (ZMod p))) (v := id) f
      (Function.injective_id.injOn)
    rw [Finset.card_univ, ZMod.card] at h
    have : F.natDegree < p := by
      rcases eq_or_ne F 0 with h0 | h0
      · rw [h0, natDegree_zero]; omega
      · exact (natDegree_lt_iff_degree_lt h0).2 h
    omega
  -- main contradiction: degree equal to p - 1
  have main : ∀ i j, i + j ≤ s → i + j * F.natDegree = p - 1 → F = 0 := by
    intro i j hij hd
    by_contra hF0
    have hne : (X ^ i * F ^ j).natDegree = p - 1 := by
      rw [natDegree_mul (pow_ne_zero _ X_ne_zero) (pow_ne_zero _ hF0), natDegree_X_pow, natDegree_pow, hd]
    have h1 := P2.sum_eval (X ^ i * F ^ j) hne.le
    simp only [eval_mul, eval_pow, eval_X, hFe] at h1
    rw [hkey i j hij, eq_comm, neg_eq_zero, ← hne, coeff_natDegree, leadingCoeff_eq_zero] at h1
    exact mul_ne_zero (pow_ne_zero _ X_ne_zero) (pow_ne_zero _ hF0) h1
  have hF1 : 2 ≤ F.natDegree := by
    by_contra h
    apply hf
    refine ⟨F.coeff 1, F.coeff 0, fun x => ?_⟩
    rw [← hFe x]
    conv_lhs => rw [Polynomial.eq_X_add_C_of_natDegree_le_one (by omega : F.natDegree ≤ 1)]
    simp
  have hF0 : F ≠ 0 := by rintro h; rw [h, natDegree_zero] at hF1; omega
  by_cases hds : s < F.natDegree
  · exact hF0 (main (p - 1 - F.natDegree) 1 (by omega) (by omega))
  · push Not at hds
    set d := F.natDegree
    have hdiv := Nat.div_add_mod (p - 1) d
    have hmod := Nat.mod_lt (p - 1) (by omega : 0 < d)
    set a := (p - 1) / d
    set b := (p - 1) % d with hb
    have ha : 2 ≤ a := by
      by_contra h
      have : d * a ≤ d * 1 := Nat.mul_le_mul_left _ (by omega)
      omega
    refine hF0 (main b a ?_ (by rw [mul_comm]; omega))
    rcases eq_or_lt_of_le hF1 with h2 | h3
    · have hb0 : b = 0 := by rw [hb, ← h2]; omega
      rw [← h2] at hdiv; omega
    · obtain ⟨e, he⟩ : ∃ e, d = e + 3 := ⟨d - 3, by omega⟩
      have e1 : d * a = e * a + 3 * a := by rw [he]; ring
      have e2 : e * 2 ≤ e * a := Nat.mul_le_mul_left _ ha
      omega

#print axioms problem2
