import Mathlib.LinearAlgebra.Lagrange
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Data.Set.Card
import Mathlib.Tactic

open Polynomial Finset
variable {p : ℕ} [Fact p.Prime]

private lemma facNZ (n : ℕ) (h : n < p) : (n.factorial : ZMod p) ≠ 0 := by
  induction n with
  | zero => simp
  | succ n ih =>
    rw [Nat.factorial_succ, Nat.cast_mul]
    exact mul_ne_zero (by rw [Ne, ZMod.natCast_eq_zero_iff]; exact Nat.not_dvd_of_pos_of_lt (by omega) h)
      (ih (by omega))

private lemma topSum (hp : 2 < p) (P : (ZMod p)[X]) (hP : P.natDegree = p-1) :
    ∑ x : ZMod p, P.eval x ≠ 0 := by
  have e : ∑ x : ZMod p, x^(p-1) = -1 := by
    rw [← add_sum_erase _ _ (mem_univ 0), zero_pow (by omega : p-1 ≠ 0), zero_add]
    trans ∑ _x ∈ (univ : Finset (ZMod p)).erase 0, (1 : ZMod p)
    · exact sum_congr rfl fun x hx => ZMod.pow_card_sub_one_eq_one (mem_erase.mp hx).1
    rw [sum_erase_eq_sub (mem_univ _)]
    simp [ZMod.card]
  simp_rw [eval_eq_sum_range]
  rw [sum_comm, sum_eq_single_of_mem P.natDegree (mem_range.mpr (by omega))]
  · rw [← Finset.mul_sum, hP, e, ← hP, ← leadingCoeff]
    exact mul_ne_zero (leadingCoeff_ne_zero.mpr (ne_zero_of_natDegree_gt (show 0 < P.natDegree by omega))) (by simp)
  · intro i hi hi'
    rw [← Finset.mul_sum, FiniteField.sum_pow_lt_card_sub_one _ _ (by
      rw [ZMod.card]; have := mem_range.mp hi; omega), mul_zero]

set_option maxHeartbeats 800000 in
theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  let D := {m : ZMod p | ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)}
  change p + 3 ≤ 2 * D.ncard
  by_contra bad
  let S := (Set.toFinite Dᶜ).toFinset
  have cnt : D.ncard + S.card = p := by
    have h := D.ncard_add_ncard_compl
    rw [Set.ncard_eq_toFinset_card Dᶜ, Nat.card_eq_fintype_card, ZMod.card] at h
    exact h
  have prime := (Fact.out : p.Prime)
  obtain ⟨t,ht⟩ := prime.odd_of_ne_two (by omega)
  let F := Lagrange.interpolate univ id f
  have E (x) : F.eval x = f x :=
    Lagrange.eval_interpolate_at_node f (Function.injective_id.injOn) (mem_univ x)
  have Fn : F ≠ 0 := by
    intro h
    exact hf ⟨0,0,fun x => by rw [← E, h]; simp⟩
  let d := F.natDegree
  have dl : 2 ≤ d := by
    by_contra! h
    refine hf ⟨F.coeff 1,F.coeff 0,fun x => ?_⟩
    rw [← E, eval_eq_sum_range' (show F.natDegree < 2 from h)]
    simp [sum_range_succ, add_comm]
  have du : d < p := by
    apply (natDegree_lt_iff_degree_lt Fn).mpr
    simpa only [card_univ, ZMod.card] using Lagrange.degree_interpolate_lt (s := univ) f Function.injective_id.injOn
  let j := (p-1)/d
  let i := (p-1)%d
  have eq : j*d+i = p-1 := by rw [mul_comm]; exact Nat.div_add_mod _ _
  have il : i < d := Nat.mod_lt _ (by omega)
  have jl : 1 ≤ j := Nat.div_pos (by omega) (by omega)
  let k := i+j
  have kl : 2*k ≤ p-1 := by
    unfold k
    by_cases h : d = 2
    · rw [h] at eq; omega
    by_cases h' : j = 1
    · rw [h', one_mul] at eq; omega
    have jj : 2 ≤ j := by omega
    have dd : 3 ≤ d := by omega
    nlinarith
  have M : ∑ x : ZMod p, x^i * f x^j ≠ 0 := by
    have deg : (X^i * F^j).natDegree = p-1 := by
      rw [natDegree_mul (pow_ne_zero _ X_ne_zero) (pow_ne_zero _ Fn), natDegree_X_pow,
        natDegree_pow, add_comm]
      exact eq
    simpa only [eval_mul, eval_pow, eval_X, E] using topSum hp _ deg
  let A (l : ℕ) := (∑ x : ZMod p, x^l * f x^(k-l)) * (k.choose l : ZMod p)
  let P : (ZMod p)[X] := ∑ l ∈ range (k+1), C (A l) * X^l
  have co (m) : P.coeff m = if m < k+1 then A m else 0 := by
    simp [P, finsetSum_coeff, coeff_C_mul_X_pow]
  have z : P = 0 := by
    apply eq_of_degrees_lt_of_eval_index_eq S (v := fun m => -m) neg_injective.injOn
    · rw [degree_lt_iff_coeff_zero]
      intro m hm
      rw [co]
      split
      · have h : m = k := by omega
        subst m
        simp [A, FiniteField.sum_pow_lt_card_sub_one (ZMod p) k (by rw [ZMod.card]; omega)]
      · rfl
    · simp
    intro m hm
    have N : m ∉ D := (Set.Finite.mem_toFinset _).mp hm
    let g (x : ZMod p) := x * -m + f x
    have inj : Function.Injective g := by
      intro x y h
      by_contra hne
      apply N
      refine ⟨x,y,hne,?_⟩
      unfold g at h
      linear_combination h
    have G : ∑ x, g x^k = 0 := by
      refine (Equiv.sum_comp (Equiv.ofBijective g (Finite.injective_iff_bijective.mp inj))
        (fun x => x^k)).trans ?_
      exact FiniteField.sum_pow_lt_card_sub_one _ _ (by rw [ZMod.card]; omega)
    rw [eval_zero, ← G]
    simp only [P, eval_finsetSum, eval_mul, eval_pow, eval_X, eval_C, A, g, add_pow]
    rw [sum_comm (s := univ)]
    apply sum_congr rfl
    intro l _
    rw [Finset.sum_mul, Finset.sum_mul]
    apply sum_congr rfl
    intro x _
    rw [mul_pow]
    ring
  have hA := co i
  rw [z, coeff_zero, if_pos (by unfold k; omega)] at hA
  unfold A at hA
  rw [show k-i=j by unfold k; omega] at hA
  have hc := congrArg (fun n : ℕ => (n : ZMod p))
    (Nat.choose_mul_factorial_mul_factorial (show i ≤ k by unfold k; omega))
  simp only [Nat.cast_mul] at hc
  apply facNZ (p := p) k (by omega)
  rw [← hc, (mul_eq_zero.mp hA.symm).resolve_left M, zero_mul, zero_mul]

#print axioms problem2