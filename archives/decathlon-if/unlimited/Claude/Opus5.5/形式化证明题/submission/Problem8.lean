import Mathlib.FieldTheory.ChevalleyWarning
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Data.Nat.Factorization.Induction

open Finset MvPolynomial

namespace P8

variable {p : ℕ} [Fact p.Prime]

lemma pow_sub_one_ite (x : ZMod p) : x ^ (p - 1) = if x = 0 then 0 else 1 := by
  split_ifs with h
  · subst h
    have := (Fact.out : p.Prime).two_le
    exact zero_pow (by omega)
  · exact ZMod.pow_card_sub_one_eq_one h

lemma card_fiber_supp {σ : Type*} [Fintype σ] [DecidableEq σ] (I : Finset σ) :
    #(univ.filter (fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0) = I)) = (p - 1) ^ #I := by
  have : univ.filter (fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0) = I) =
      Fintype.piFinset (fun i => if i ∈ I then univ.filter (fun y : ZMod p => y ≠ 0) else {0}) := by
    ext x
    simp only [mem_filter, mem_univ, true_and, Fintype.mem_piFinset]
    constructor
    · rintro rfl i
      by_cases h : x i = 0 <;> simp [h]
    · intro h
      ext i
      have := h i
      by_cases hi : i ∈ I <;> simp_all
  rw [this, Fintype.card_piFinset]
  have h1 : #(univ.filter (fun y : ZMod p => y ≠ 0)) = p - 1 := by
    rw [filter_ne' univ (0 : ZMod p), card_erase_of_mem (mem_univ _), card_univ, ZMod.card]
  simp only [apply_ite card, h1, card_singleton]
  rw [prod_ite_mem, univ_inter, prod_const]

lemma cw_fintype {σ : Type*} [Fintype σ] [DecidableEq σ] (b : σ → ZMod p × ZMod p) (c : ZMod p)
    (h : 3 * (p - 1) < Fintype.card σ) :
    (∑ I : Finset σ, if (∑ i ∈ I, b i = 0 ∧ ((#I : ℕ) : ZMod p) = c)
      then (-1 : ZMod p) ^ #I else 0) = 0 := by
  classical
  let f : Fin 3 → MvPolynomial σ (ZMod p) :=
    ![∑ i, C (b i).1 * X i ^ (p - 1), ∑ i, C (b i).2 * X i ^ (p - 1),
      ∑ i, X i ^ (p - 1) - C c]
  have hd1 : ∀ w : σ → ZMod p, (∑ i, C (w i) * X i ^ (p - 1) : MvPolynomial σ (ZMod p)).totalDegree
      ≤ p - 1 := by
    intro w
    apply totalDegree_finsetSum_le
    intro i _
    calc (C (w i) * X i ^ (p - 1) : MvPolynomial σ (ZMod p)).totalDegree
        ≤ (C (w i) : MvPolynomial σ (ZMod p)).totalDegree + (X i ^ (p - 1) : MvPolynomial σ (ZMod p)).totalDegree :=
          totalDegree_mul _ _
      _ ≤ 0 + (p - 1) := by
          gcongr
          · simp
          · exact (totalDegree_X_pow _ _).le
      _ = p - 1 := by simp
  have hd3 : (∑ i, X i ^ (p - 1) - C c : MvPolynomial σ (ZMod p)).totalDegree ≤ p - 1 := by
    have := hd1 (fun _ => 1)
    simp only [map_one, one_mul] at this
    calc _ ≤ max (∑ i, X i ^ (p - 1) : MvPolynomial σ (ZMod p)).totalDegree (C c : MvPolynomial σ (ZMod p)).totalDegree :=
          totalDegree_sub _ _
      _ ≤ p - 1 := by simp [this]
  have hdeg : ∑ j, (f j).totalDegree < Fintype.card σ := by
    rw [Fin.sum_univ_three]
    have := hd1 (fun i => (b i).1)
    have := hd1 (fun i => (b i).2)
    simp only [f, Matrix.cons_val_zero, Matrix.cons_val_one, Matrix.cons_val_two,
      Matrix.head_cons, Matrix.tail_cons]
    omega
  have hdvd := char_dvd_card_solutions_of_fintype_sum_lt p hdeg
  set supp : (σ → ZMod p) → Finset σ := fun x => univ.filter (fun i => x i ≠ 0) with hsupp
  have hsum : ∀ (x : σ → ZMod p) (w : σ → ZMod p), ∑ i, w i * x i ^ (p - 1) = ∑ i ∈ supp x, w i := by
    intro x w
    rw [hsupp, sum_filter]
    refine sum_congr rfl fun i _ => ?_
    rw [pow_sub_one_ite]
    split_ifs <;> simp_all
  let Q : Finset σ → Prop := fun I => ∑ i ∈ I, b i = 0 ∧ ((#I : ℕ) : ZMod p) = c
  have hQ : ∀ x : σ → ZMod p, (∀ j, eval x (f j) = 0) ↔ Q (supp x) := by
    intro x
    have e1 : eval x (f 0) = ∑ i ∈ supp x, (b i).1 := by
      rw [← hsum]; simp [f]
    have e2 : eval x (f 1) = ∑ i ∈ supp x, (b i).2 := by
      rw [← hsum]; simp [f]
    have e3 : eval x (f 2) = ((#(supp x) : ℕ) : ZMod p) - c := by
      have := hsum x (fun _ => 1)
      simp only [one_mul, sum_const, nsmul_eq_mul, mul_one] at this
      simp [f, this]
    have hb : ∀ I : Finset σ, (∑ i ∈ I, b i = 0) ↔ (∑ i ∈ I, (b i).1 = 0 ∧ ∑ i ∈ I, (b i).2 = 0) := by
      intro I
      rw [Prod.ext_iff, Prod.fst_sum, Prod.snd_sum]
      rfl
    simp only [Q, hb]
    constructor
    · intro h
      have h0 := h 0
      have h1 := h 1
      have h2 := h 2
      rw [e1] at h0
      rw [e2] at h1
      rw [e3, sub_eq_zero] at h2
      exact ⟨⟨h0, h1⟩, h2⟩
    · rintro ⟨⟨h0, h1⟩, h2⟩ j
      fin_cases j
      · simpa [e1] using h0
      · simpa [e2] using h1
      · show eval x (f 2) = 0
        rw [e3, h2, sub_self]
  have hcard : Fintype.card {x : σ → ZMod p // ∀ j, eval x (f j) = 0} =
      ∑ I : Finset σ, if Q I then (p - 1) ^ #I else 0 := by
    rw [Fintype.card_subtype]
    rw [card_eq_sum_card_fiberwise (f := supp) (t := univ) (fun _ _ => mem_coe.2 (mem_univ _))]
    refine sum_congr rfl fun I _ => ?_
    rw [filter_filter]
    split_ifs with hI
    · rw [← card_fiber_supp I]
      congr 1
      apply filter_congr
      intro x _
      rw [hQ]
      constructor
      · exact fun h => h.2
      · intro h
        refine ⟨?_, h⟩
        show Q (supp x)
        rw [show supp x = I from h]
        exact hI
    · rw [card_eq_zero, filter_eq_empty_iff]
      rintro x _ ⟨h1, h2⟩
      rw [hQ, h2] at h1
      exact hI h1
  have hdvd2 : p ∣ ∑ I : Finset σ, (if Q I then (p - 1) ^ #I else 0) := by
    rw [← hcard]; convert hdvd
  have := (ZMod.natCast_eq_zero_iff _ p).2 hdvd2
  push_cast at this
  refine Eq.trans ?_ this
  refine sum_congr rfl fun I _ => ?_
  have hp1 : ((p - 1 : ℕ) : ZMod p) = -1 := by
    have := (Fact.out : p.Prime).one_le
    rw [Nat.cast_sub this, ZMod.natCast_self]
    simp
  split_ifs with hI
  · rw [hp1]
  · rfl

/-- number of zero-sum `k`-subsets of `t` -/
def N {ι : Type*} (a : ι → ZMod p × ZMod p) (k : ℕ) (t : Finset ι) : ℕ :=
  #((t.powersetCard k).filter (fun I => ∑ i ∈ I, a i = 0))

lemma cw_finset {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (t : Finset ι) (c : ZMod p)
    (h : 3 * (p - 1) < #t) :
    (∑ I ∈ t.powerset, if (∑ i ∈ I, a i = 0 ∧ ((#I : ℕ) : ZMod p) = c)
      then (-1 : ZMod p) ^ #I else 0) = 0 := by
  have := cw_fintype (σ := t) (fun i => a i) c (by simpa using h)
  refine Eq.trans ?_ this
  symm
  apply Finset.sum_nbij' (fun I => I.map (Function.Embedding.subtype _))
    (fun I => I.subtype (· ∈ t))
  · intro I _
    rw [mem_powerset]
    intro x hx
    exact property_of_mem_map_subtype I hx
  · intro I _
    exact mem_univ _
  · intro I _
    ext x
    simp
  · intro I hI
    rw [mem_powerset] at hI
    exact subtype_map_of_mem (fun x hx => hI hx)
  · intro I _
    simp [sum_map, card_map]

lemma expand {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (t : Finset ι) (c : ZMod p)
    (S : Finset ℕ) (hS : ∀ k ≤ #t, ((k : ℕ) : ZMod p) = c → k ∈ S)
    (hS' : ∀ k ∈ S, ((k : ℕ) : ZMod p) = c) :
    (∑ I ∈ t.powerset, if (∑ i ∈ I, a i = 0 ∧ ((#I : ℕ) : ZMod p) = c)
      then (-1 : ZMod p) ^ #I else 0) = ∑ k ∈ S, (-1 : ZMod p) ^ k * (N a k t : ZMod p) := by
  rw [← sum_filter]
  rw [← sum_fiberwise_of_maps_to (g := card) (t := S)]
  · refine sum_congr rfl fun k hk => ?_
    rw [sum_congr rfl (fun I hI => by rw [(mem_filter.1 hI).2])]
    rw [sum_const, nsmul_eq_mul, mul_comm]
    congr 2
    unfold N
    congr 1
    rw [powersetCard_eq_filter, filter_filter, filter_filter]
    apply filter_congr
    intro I _
    constructor
    · rintro ⟨⟨h1, _⟩, h3⟩
      exact ⟨h3, h1⟩
    · rintro ⟨h1, h2⟩
      refine ⟨⟨h2, ?_⟩, h1⟩
      rw [h1]
      exact hS' k hk
  · intro I hI
    rw [mem_filter, mem_powerset] at hI
    exact hS _ (card_le_card hI.1) hI.2.2

lemma N_zero {ι : Type*} (a : ι → ZMod p × ZMod p) (t : Finset ι) : N a 0 t = 1 := by
  unfold N
  rw [powersetCard_zero, filter_singleton]
  simp

lemma N_eq_zero_of_lt {ι : Type*} (a : ι → ZMod p × ZMod p) (t : Finset ι) (k : ℕ) (hk : #t < k) :
    N a k t = 0 := by
  unfold N
  rw [powersetCard_eq_empty.2 hk]
  simp

lemma odd_p (hp3 : 3 ≤ p) : Odd p := (Fact.out : p.Prime).odd_of_ne_two (by omega)

lemma X1 {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (t : Finset ι) (hp3 : 3 ≤ p)
    (ht : #t = 4 * p - 3) :
    (1 : ZMod p) - N a p t + N a (2 * p) t - N a (3 * p) t = 0 := by
  have hodd := odd_p hp3
  have h := cw_finset a t 0 (by omega)
  rw [expand a t 0 {0, p, 2 * p, 3 * p} ?_ ?_] at h
  · rw [sum_insert (by simp only [mem_insert, mem_singleton]; omega),
      sum_insert (by simp only [mem_insert, mem_singleton]; omega),
      sum_insert (by simp only [mem_insert, mem_singleton]; omega), sum_singleton] at h
    rw [N_zero] at h
    have e1 : (-1 : ZMod p) ^ p = -1 := hodd.neg_one_pow
    have e2 : (-1 : ZMod p) ^ (2 * p) = 1 := (even_two_mul p).neg_one_pow
    have e3 : (-1 : ZMod p) ^ (3 * p) = -1 := (Odd.mul (by decide) hodd).neg_one_pow
    rw [e1, e2, e3, pow_zero] at h
    push_cast at h
    linear_combination h
  · intro k hk hk0
    rw [ZMod.natCast_eq_zero_iff] at hk0
    obtain ⟨m, rfl⟩ := hk0
    have : m < 4 := by
      by_contra hm
      push Not at hm
      have : p * 4 ≤ p * m := Nat.mul_le_mul_left p hm
      omega
    interval_cases m <;> simp [mul_comm]
  · intro k hk
    simp only [mem_insert, mem_singleton] at hk
    rcases hk with rfl | rfl | rfl | rfl <;> simp

lemma X2 {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (t : Finset ι) (hp3 : 3 ≤ p)
    (ht : #t = 4 * p - 3) :
    (N a (p - 1) t : ZMod p) - N a (2 * p - 1) t + N a (3 * p - 1) t = 0 := by
  have hodd := odd_p hp3
  have h := cw_finset a t (-1) (by omega)
  rw [expand a t (-1) {p - 1, 2 * p - 1, 3 * p - 1} ?_ ?_] at h
  · rw [sum_insert (by simp only [mem_insert, mem_singleton]; omega),
      sum_insert (by simp only [mem_insert, mem_singleton]; omega), sum_singleton] at h
    obtain ⟨q, hq⟩ := hodd
    have e1 : (-1 : ZMod p) ^ (p - 1) = 1 := Even.neg_one_pow ⟨q, by omega⟩
    have e2 : (-1 : ZMod p) ^ (2 * p - 1) = -1 := Odd.neg_one_pow ⟨2 * q, by omega⟩
    have e3 : (-1 : ZMod p) ^ (3 * p - 1) = 1 := Even.neg_one_pow ⟨3 * q + 1, by omega⟩
    rw [e1, e2, e3] at h
    linear_combination h
  · intro k hk hk0
    have : ((k + 1 : ℕ) : ZMod p) = 0 := by push_cast; rw [hk0]; ring
    rw [ZMod.natCast_eq_zero_iff] at this
    obtain ⟨m, hm⟩ := this
    have : m < 4 := by
      by_contra hm'
      push Not at hm'
      have : p * 4 ≤ p * m := Nat.mul_le_mul_left p hm'
      omega
    have hm0 : m ≠ 0 := by rintro rfl; omega
    simp only [mem_insert, mem_singleton]
    interval_cases m <;> omega
  · intro k hk
    simp only [mem_insert, mem_singleton] at hk
    rcases hk with rfl | rfl | rfl
    · rw [Nat.cast_sub (by omega)]; simp
    · rw [Nat.cast_sub (by omega)]; simp
    · rw [Nat.cast_sub (by omega)]; simp

lemma X3 {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (t : Finset ι) (hp3 : 3 ≤ p)
    (ht1 : 3 * p - 2 ≤ #t) (ht2 : #t < 3 * p) :
    (1 : ZMod p) - N a p t + N a (2 * p) t = 0 := by
  have hodd := odd_p hp3
  have h := cw_finset a t 0 (by omega)
  rw [expand a t 0 {0, p, 2 * p} ?_ ?_] at h
  · rw [sum_insert (by simp only [mem_insert, mem_singleton]; omega),
      sum_insert (by simp only [mem_insert, mem_singleton]; omega), sum_singleton] at h
    rw [N_zero] at h
    have e1 : (-1 : ZMod p) ^ p = -1 := hodd.neg_one_pow
    have e2 : (-1 : ZMod p) ^ (2 * p) = 1 := (even_two_mul p).neg_one_pow
    rw [e1, e2, pow_zero] at h
    push_cast at h
    linear_combination h
  · intro k hk hk0
    rw [ZMod.natCast_eq_zero_iff] at hk0
    obtain ⟨m, rfl⟩ := hk0
    have : m < 3 := by
      by_contra hm
      push Not at hm
      have : p * 3 ≤ p * m := Nat.mul_le_mul_left p hm
      omega
    interval_cases m <;> simp [mul_comm]
  · intro k hk
    simp only [mem_insert, mem_singleton] at hk
    rcases hk with rfl | rfl | rfl <;> simp

lemma N_insert {α : Type*} [DecidableEq α] (a : α → ZMod p × ZMod p) (s : Finset α) (x : α)
    (hx : x ∉ s) (hax : a x = 0) (k : ℕ) :
    N a (k + 1) (insert x s) = N a (k + 1) s + N a k s := by
  unfold N
  rw [powersetCard_succ_insert hx, filter_union, card_union_of_disjoint]
  · congr 1
    rw [filter_image, card_image_of_injOn]
    · congr 1
      apply filter_congr
      intro I hI
      rw [mem_powersetCard] at hI
      have : x ∉ I := fun h => hx (hI.1 h)
      rw [sum_insert this, hax, zero_add]
    · intro I hI J hJ hIJ
      rw [mem_coe, mem_filter, mem_powersetCard] at hI hJ
      have hxI : x ∉ I := fun h => hx (hI.1.1 h)
      have hxJ : x ∉ J := fun h => hx (hJ.1.1 h)
      rw [← erase_insert hxI, ← erase_insert hxJ]
      rw [hIJ]
  · rw [disjoint_left]
    intro I hI hI'
    rw [mem_filter, mem_powersetCard] at hI
    rw [mem_filter, mem_image] at hI'
    obtain ⟨J, _, rfl⟩ := hI'.1
    exact hx (hI.1.1 (mem_insert_self x J))

lemma N_map {ι α : Type*} (a : ι → ZMod p × ZMod p) (a' : α → ZMod p × ZMod p) (f : ι ↪ α)
    (h : ∀ i, a' (f i) = a i) (k : ℕ) (X : Finset ι) : N a' k (X.map f) = N a k X := by
  unfold N
  rw [powersetCard_map, filter_map, card_map]
  congr 1
  apply filter_congr
  intro I _
  simp [sum_map, h]

lemma X4 {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (X : Finset ι) (hp3 : 3 ≤ p)
    (hX : #X = 3 * p - 3) :
    (1 : ZMod p) - N a (p - 1) X - N a p X + N a (2 * p - 1) X + N a (2 * p) X = 0 := by
  let a' : Option ι → ZMod p × ZMod p := fun o => o.elim 0 a
  have hnone : none ∉ X.map Function.Embedding.some := by simp
  have hc : #(insert none (X.map Function.Embedding.some)) = 3 * p - 2 := by
    rw [card_insert_of_notMem hnone, card_map]; omega
  have h := X3 a' (insert none (X.map Function.Embedding.some)) hp3 (by omega) (by omega)
  have hm : ∀ k, N a' k (X.map Function.Embedding.some) = N a k X :=
    fun k => N_map a a' _ (fun i => rfl) k X
  have h1 := N_insert a' (X.map Function.Embedding.some) none hnone rfl (p - 1)
  have h2 := N_insert a' (X.map Function.Embedding.some) none hnone rfl (2 * p - 1)
  rw [show p - 1 + 1 = p by omega, hm, hm] at h1
  rw [show 2 * p - 1 + 1 = 2 * p by omega, hm, hm] at h2
  rw [h1, h2] at h
  push_cast at h
  linear_combination h

lemma N_compl {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (X : Finset ι)
    (hX : ∑ i ∈ X, a i = 0) (k : ℕ) (hk : k ≤ #X) : N a k X = N a (#X - k) X := by
  unfold N
  apply card_nbij' (fun I => X \ I) (fun I => X \ I)
  · intro I hI
    rw [mem_coe, mem_filter, mem_powersetCard] at hI ⊢
    refine ⟨⟨sdiff_subset, ?_⟩, ?_⟩
    · rw [card_sdiff_of_subset hI.1.1, hI.1.2]
    · rw [sum_sdiff_eq_sub hI.1.1, hX, hI.2, sub_zero]
  · intro I hI
    rw [mem_coe, mem_filter, mem_powersetCard] at hI ⊢
    refine ⟨⟨sdiff_subset, ?_⟩, ?_⟩
    · rw [card_sdiff_of_subset hI.1.1, hI.1.2]; omega
    · rw [sum_sdiff_eq_sub hI.1.1, hX, hI.2, sub_zero]
  · intro I hI
    rw [mem_coe, mem_filter, mem_powersetCard] at hI
    exact Finset.sdiff_sdiff_eq_self hI.1.1
  · intro I hI
    rw [mem_coe, mem_filter, mem_powersetCard] at hI
    exact Finset.sdiff_sdiff_eq_self hI.1.1

lemma card_supsets {α : Type*} [DecidableEq α] (J I : Finset α) (hI : I ⊆ J) (m : ℕ)
    (hm : #I ≤ m) (Q : Finset α → Prop) [DecidablePred Q] :
    #((J.powersetCard m).filter (fun X => I ⊆ X ∧ Q X)) =
      #(((J \ I).powersetCard (m - #I)).filter (fun K => Q (K ∪ I))) := by
  apply card_nbij' (fun X => X \ I) (fun K => K ∪ I)
  · intro X hX
    rw [mem_coe, mem_filter, mem_powersetCard] at hX ⊢
    refine ⟨⟨sdiff_subset_sdiff hX.1.1 subset_rfl, ?_⟩, ?_⟩
    · rw [card_sdiff_of_subset hX.2.1, hX.1.2]
    · rw [sdiff_union_of_subset hX.2.1]; exact hX.2.2
  · intro K hK
    rw [mem_coe, mem_filter, mem_powersetCard] at hK ⊢
    have hdisj : Disjoint K I := by
      rw [disjoint_left]
      intro x hxK hxI
      exact (mem_sdiff.1 (hK.1.1 hxK)).2 hxI
    refine ⟨⟨union_subset (hK.1.1.trans sdiff_subset) hI, ?_⟩, subset_union_right, hK.2⟩
    rw [card_union_of_disjoint hdisj, hK.1.2]; omega
  · intro X hX
    rw [mem_coe, mem_filter, mem_powersetCard] at hX
    exact sdiff_union_of_subset hX.2.1
  · intro K hK
    rw [mem_coe, mem_filter, mem_powersetCard] at hK
    have hdisj : Disjoint K I := by
      rw [disjoint_left]
      intro x hxK hxI
      exact (mem_sdiff.1 (hK.1.1 hxK)).2 hxI
    exact union_sdiff_cancel_right hdisj

lemma sum_N_eq {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p) (J : Finset ι) (m k : ℕ)
    (P : Finset ι → Prop) [DecidablePred P] :
    ∑ X ∈ (J.powersetCard m).filter P, N a k X =
      ∑ I ∈ (J.powersetCard k).filter (fun I => ∑ i ∈ I, a i = 0),
        #((J.powersetCard m).filter (fun X => I ⊆ X ∧ P X)) := by
  have h1 : ∀ X ∈ (J.powersetCard m).filter P, N a k X =
      ∑ I ∈ (J.powersetCard k).filter (fun I => ∑ i ∈ I, a i = 0), if I ⊆ X then 1 else 0 := by
    intro X hX
    rw [mem_filter, mem_powersetCard] at hX
    unfold N
    rw [← card_filter]
    congr 1
    ext I
    simp only [mem_filter, mem_powersetCard]
    constructor
    · rintro ⟨⟨h1, h2⟩, h3⟩
      exact ⟨⟨⟨h1.trans hX.1.1, h2⟩, h3⟩, h1⟩
    · rintro ⟨⟨⟨_, h2⟩, h3⟩, h4⟩
      exact ⟨⟨h4, h2⟩, h3⟩
  rw [sum_congr rfl h1, sum_comm]
  refine sum_congr rfl fun I _ => ?_
  rw [← card_filter, filter_filter]
  congr 1
  apply filter_congr
  intro X _
  exact and_comm

lemma choose_mod (r1 q1 r2 q2 : ℕ) (h1 : r1 < p) (h2 : r2 < p) :
    ((Nat.choose (r1 + p * q1) (r2 + p * q2) : ℕ) : ZMod p) =
      (Nat.choose r1 r2 : ZMod p) * (Nat.choose q1 q2 : ZMod p) := by
  have := Choose.choose_modEq_choose_mod_mul_choose_div_nat (n := r1 + p * q1) (k := r2 + p * q2)
    (p := p)
  rw [← ZMod.natCast_eq_natCast_iff] at this
  have hp : 0 < p := (Fact.out : p.Prime).pos
  rw [this, Nat.add_mul_mod_self_left, Nat.add_mul_mod_self_left, Nat.mod_eq_of_lt h1,
    Nat.mod_eq_of_lt h2, Nat.add_mul_div_left _ _ hp, Nat.add_mul_div_left _ _ hp,
    Nat.div_eq_of_lt h1, Nat.div_eq_of_lt h2]
  push_cast
  simp

theorem kemnitz_odd_prime (hp3 : 3 ≤ p) {ι : Type*} [DecidableEq ι] (a : ι → ZMod p × ZMod p)
    (J : Finset ι) (hJ : #J = 4 * p - 3) : ∃ t ⊆ J, #t = p ∧ ∑ i ∈ t, a i = 0 := by
  by_contra hcon
  push Not at hcon
  have hNp : ∀ X ⊆ J, N a p X = 0 := by
    intro X hX
    unfold N
    rw [card_eq_zero, filter_eq_empty_iff]
    intro I hI
    rw [mem_powersetCard] at hI
    exact hcon I (hI.1.trans hX) hI.2
  have hN3p : N a (3 * p) J = 0 := by
    unfold N
    rw [card_eq_zero, filter_eq_empty_iff]
    intro Y hY hYs
    rw [mem_powersetCard] at hY
    obtain ⟨y, hy⟩ : Y.Nonempty := by rw [← card_pos, hY.2]; omega
    have hc : #(Y.erase y) = 3 * p - 1 := by rw [card_erase_of_mem hy, hY.2]
    have h := X3 a (Y.erase y) hp3 (by omega) (by omega)
    rw [hNp _ ((erase_subset y Y).trans hY.1)] at h
    have h2p : N a (2 * p) (Y.erase y) = 0 := by
      unfold N
      rw [card_eq_zero, filter_eq_empty_iff]
      intro K hK hKs
      rw [mem_powersetCard] at hK
      have hKY : K ⊆ Y := hK.1.trans (erase_subset y Y)
      apply hcon (Y \ K) (sdiff_subset.trans hY.1)
      · rw [card_sdiff_of_subset hKY, hY.2, hK.2]; omega
      · rw [sum_sdiff_eq_sub hKY, hYs, hKs, sub_zero]
    rw [h2p] at h
    simp at h
  have E1 := X1 a J hp3 hJ
  have E2 := X2 a J hp3 hJ
  have E3 : (3 : ZMod p) - 2 * N a (p - 1) J - 2 * N a p J + N a (2 * p - 1) J
      + N a (2 * p) J = 0 := by
    have hz : ∑ X ∈ J.powersetCard (3 * p - 3), ((1 : ZMod p) - N a (p - 1) X - N a p X
        + N a (2 * p - 1) X + N a (2 * p) X) = 0 := by
      apply sum_eq_zero
      intro X hX
      rw [mem_powersetCard] at hX
      exact X4 a X hp3 hX.2
    have hs : ∀ k, k ≤ 3 * p - 3 → ∑ X ∈ J.powersetCard (3 * p - 3), (N a k X : ZMod p) =
        (N a k J : ZMod p) * ((Nat.choose (4 * p - 3 - k) (3 * p - 3 - k) : ℕ) : ZMod p) := by
      intro k hk
      rw [← Nat.cast_sum, ← Nat.cast_mul]
      congr 1
      have := sum_N_eq a J (3 * p - 3) k (fun _ => True)
      rw [filter_true_of_mem (fun _ _ => trivial)] at this
      rw [this]
      rw [sum_congr rfl (g := fun _ => Nat.choose (4 * p - 3 - k) (3 * p - 3 - k))]
      · rw [sum_const, smul_eq_mul]
        rfl
      · intro I hI
        rw [mem_filter, mem_powersetCard] at hI
        have := card_supsets J I hI.1.1 (3 * p - 3) (by omega) (fun _ => True)
        rw [this, filter_true_of_mem (fun _ _ => trivial), card_powersetCard,
          card_sdiff_of_subset hI.1.1, hJ, hI.1.2]
    simp only [sum_add_distrib, sum_sub_distrib, sum_const, card_powersetCard, hJ, nsmul_eq_mul,
      mul_one] at hz
    rw [hs _ (by omega), hs _ (by omega), hs _ (by omega), hs _ (by omega)] at hz
    have c0 : ((Nat.choose (4 * p - 3) (3 * p - 3) : ℕ) : ZMod p) = 3 := by
      rw [show 4 * p - 3 = (p - 3) + p * 3 by omega, show 3 * p - 3 = (p - 3) + p * 2 by omega,
        choose_mod _ _ _ _ (by omega) (by omega)]
      simp [Nat.choose_self]
    have c1 : ((Nat.choose (4 * p - 3 - (p - 1)) (3 * p - 3 - (p - 1)) : ℕ) : ZMod p) = 2 := by
      rw [show 4 * p - 3 - (p - 1) = (p - 2) + p * 2 by omega,
        show 3 * p - 3 - (p - 1) = (p - 2) + p * 1 by omega,
        choose_mod _ _ _ _ (by omega) (by omega)]
      simp [Nat.choose_self]
    have c2 : ((Nat.choose (4 * p - 3 - p) (3 * p - 3 - p) : ℕ) : ZMod p) = 2 := by
      rw [show 4 * p - 3 - p = (p - 3) + p * 2 by omega,
        show 3 * p - 3 - p = (p - 3) + p * 1 by omega,
        choose_mod _ _ _ _ (by omega) (by omega)]
      simp [Nat.choose_self]
    have c3 : ((Nat.choose (4 * p - 3 - (2 * p - 1)) (3 * p - 3 - (2 * p - 1)) : ℕ) : ZMod p)
        = 1 := by
      rw [show 4 * p - 3 - (2 * p - 1) = (p - 2) + p * 1 by omega,
        show 3 * p - 3 - (2 * p - 1) = (p - 2) + p * 0 by omega,
        choose_mod _ _ _ _ (by omega) (by omega)]
      simp [Nat.choose_self]
    have c4 : ((Nat.choose (4 * p - 3 - 2 * p) (3 * p - 3 - 2 * p) : ℕ) : ZMod p) = 1 := by
      rw [show 4 * p - 3 - 2 * p = (p - 3) + p * 1 by omega,
        show 3 * p - 3 - 2 * p = (p - 3) + p * 0 by omega,
        choose_mod _ _ _ _ (by omega) (by omega)]
      simp [Nat.choose_self]
    rw [c0, c1, c2, c3, c4] at hz
    linear_combination hz
  have E4 : (N a (p - 1) J : ZMod p) = N a (3 * p - 1) J := by
    have hdc := sum_N_eq a J (3 * p - 1) (p - 1) (fun X => ∑ i ∈ X, a i = 0)
    have hL : ∀ X ∈ (J.powersetCard (3 * p - 1)).filter (fun X => ∑ i ∈ X, a i = 0),
        ((N a (p - 1) X : ℕ) : ZMod p) = -1 := by
      intro X hX
      rw [mem_filter, mem_powersetCard] at hX
      have h := X3 a X hp3 (by omega) (by omega)
      rw [hNp X hX.1.1, N_compl a X hX.2 (2 * p) (by omega), hX.1.2,
        show 3 * p - 1 - 2 * p = p - 1 by omega] at h
      push_cast at h
      linear_combination h
    have hR : ∀ I ∈ (J.powersetCard (p - 1)).filter (fun I => ∑ i ∈ I, a i = 0),
        ((#((J.powersetCard (3 * p - 1)).filter (fun X => I ⊆ X ∧ ∑ i ∈ X, a i = 0)) : ℕ)
          : ZMod p) = -1 := by
      intro I hI
      rw [mem_filter, mem_powersetCard] at hI
      rw [card_supsets J I hI.1.1 (3 * p - 1) (by omega)]
      have hJI : #(J \ I) = 3 * p - 2 := by
        rw [card_sdiff_of_subset hI.1.1, hJ, hI.1.2]; omega
      have h := X3 a (J \ I) hp3 (by omega) (by omega)
      rw [hNp _ sdiff_subset] at h
      have : N a (2 * p) (J \ I) = #(((J \ I).powersetCard (3 * p - 1 - #I)).filter
          (fun K => ∑ i ∈ K ∪ I, a i = 0)) := by
        unfold N
        rw [hI.1.2, show 3 * p - 1 - (p - 1) = 2 * p by omega]
        congr 1
        apply filter_congr
        intro K hK
        rw [mem_powersetCard] at hK
        have hdisj : Disjoint K I := by
          rw [disjoint_left]
          intro x hxK hxI
          exact (mem_sdiff.1 (hK.1 hxK)).2 hxI
        rw [sum_union hdisj, hI.2, add_zero]
      rw [← this]
      push_cast at h
      linear_combination h
    have := congrArg (fun n : ℕ => (n : ZMod p)) hdc
    simp only [Nat.cast_sum] at this
    rw [sum_congr rfl hL, sum_congr rfl hR] at this
    simp only [sum_const, nsmul_eq_mul, mul_neg, mul_one] at this
    unfold N
    linear_combination this
  rw [hNp J subset_rfl, hN3p] at E1
  rw [hNp J subset_rfl] at E3
  push_cast at E1 E3
  have h2 : ((2 : ℕ) : ZMod p) = 0 := by
    push_cast
    linear_combination E3 - E1 + E2 + E4
  rw [ZMod.natCast_eq_zero_iff] at h2
  have := Nat.le_of_dvd two_pos h2
  omega

theorem kemnitz_two {ι : Type*} [DecidableEq ι] (a : ι → ZMod 2 × ZMod 2) (J : Finset ι)
    (hJ : #J = 5) : ∃ t ⊆ J, #t = 2 ∧ ∑ i ∈ t, a i = 0 := by
  obtain ⟨x, hx, y, hy, hxy, h⟩ := Finset.exists_ne_map_eq_of_card_lt_of_maps_to
    (t := (univ : Finset (ZMod 2 × ZMod 2))) (f := a)
    (by rw [hJ, card_univ, Fintype.card_prod, ZMod.card]; norm_num) (fun _ _ => mem_coe.2 (mem_univ _))
  refine ⟨{x, y}, ?_, card_pair hxy, ?_⟩
  · intro z hz
    rw [mem_insert, mem_singleton] at hz
    rcases hz with rfl | rfl <;> assumption
  · rw [sum_pair hxy, h]
    have : ∀ z : ZMod 2 × ZMod 2, z + z = 0 := by decide
    exact this _

theorem kemnitz_prime_int {q : ℕ} (hq : q.Prime) {ι : Type*} [DecidableEq ι] (a : ι → ℤ × ℤ)
    (s : Finset ι) (hs : 4 * q - 3 ≤ #s) :
    ∃ t ⊆ s, #t = q ∧ (q : ℤ) ∣ (∑ i ∈ t, a i).1 ∧ (q : ℤ) ∣ (∑ i ∈ t, a i).2 := by
  have := Fact.mk hq
  obtain ⟨J, hJs, hJ⟩ := exists_subset_card_eq hs
  let a' : ι → ZMod q × ZMod q := fun i => (((a i).1 : ZMod q), ((a i).2 : ZMod q))
  have key : ∃ t ⊆ J, #t = q ∧ ∑ i ∈ t, a' i = 0 := by
    rcases hq.eq_two_or_odd' with rfl | hodd
    · exact kemnitz_two a' J hJ
    · have h2 := hq.two_le
      obtain ⟨k, hk⟩ := hodd
      exact kemnitz_odd_prime (by omega) a' J hJ
  obtain ⟨t, htJ, ht, hsum⟩ := key
  refine ⟨t, htJ.trans hJs, ht, ?_, ?_⟩
  · rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Prod.fst_sum]
    push_cast
    have := congrArg Prod.fst hsum
    simpa [Prod.fst_sum, a'] using this
  · rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Prod.snd_sum]
    push_cast
    have := congrArg Prod.snd hsum
    simpa [Prod.snd_sum, a'] using this

universe u

lemma arith_aux (m n k S U R : ℕ) (hs : 4 * (m * n) - 3 ≤ S) (h1 : U ≤ k * n) (h2 : S - U ≤ R)
    (hk : k + 1 ≤ 4 * m - 3) (hm : 2 ≤ m) : 4 * n - 3 ≤ R := by
  have h3 : k * n ≤ 4 * (m * n) - 4 * n := by
    have : k ≤ 4 * m - 4 := by omega
    calc k * n ≤ (4 * m - 4) * n := Nat.mul_le_mul_right n this
      _ = 4 * (m * n) - 4 * n := by rw [Nat.sub_mul, mul_assoc]
  have h4 : 4 * n ≤ 4 * (m * n) := by
    have : 1 * n ≤ m * n := Nat.mul_le_mul_right n (by omega)
    omega
  omega

theorem kemnitz_int (n : ℕ) : ∀ {ι : Type u} [DecidableEq ι] (a : ι → ℤ × ℤ) (s : Finset ι),
    4 * n - 3 ≤ #s →
    ∃ t ⊆ s, #t = n ∧ (n : ℤ) ∣ (∑ i ∈ t, a i).1 ∧ (n : ℤ) ∣ (∑ i ∈ t, a i).2 := by
  induction n using Nat.prime_composite_induction with
  | zero =>
    intro ι _ a s _
    exact ⟨∅, empty_subset _, by simp, by simp, by simp⟩
  | one =>
    intro ι _ a s hs
    obtain ⟨t, hts, ht⟩ := exists_subset_card_eq hs
    exact ⟨t, hts, ht, by simp, by simp⟩
  | prime p hp =>
    intro ι _ a s hs
    exact kemnitz_prime_int hp a s hs
  | composite m hm ihm n hn ihn =>
    intro ι _ a s hs
    classical
    suffices H : ∀ k ≤ 4 * m - 3, ∃ 𝒜 : Finset (Finset ι), #𝒜 = k ∧
        (𝒜 : Set (Finset ι)).Pairwise _root_.Disjoint ∧
        ∀ ⦃t⦄, t ∈ 𝒜 → t ⊆ s ∧ #t = n ∧ (n : ℤ) ∣ (∑ i ∈ t, a i).1 ∧
          (n : ℤ) ∣ (∑ i ∈ t, a i).2 by
      obtain ⟨𝒜, h𝒜card, h𝒜disj, h𝒜⟩ := H _ le_rfl
      obtain ⟨ℬ, hℬ𝒜, hℬcard, hℬ1, hℬ2⟩ :=
        ihm (fun t => ((∑ i ∈ t, a i).1 / n, (∑ i ∈ t, a i).2 / n)) 𝒜 h𝒜card.ge
      refine ⟨ℬ.biUnion fun x => x, biUnion_subset.2 fun t ht => (h𝒜 (hℬ𝒜 ht)).1, ?_, ?_, ?_⟩
      · rw [card_biUnion (h𝒜disj.mono hℬ𝒜), sum_const_nat fun t ht => (h𝒜 (hℬ𝒜 ht)).2.1,
          hℬcard]
      · rw [sum_biUnion (h𝒜disj.mono hℬ𝒜), Prod.fst_sum]
        have : ∀ t ∈ ℬ, (∑ i ∈ t, a i).1 = n * ((∑ i ∈ t, a i).1 / n) :=
          fun t ht => (Int.mul_ediv_cancel' (h𝒜 (hℬ𝒜 ht)).2.2.1).symm
        rw [sum_congr rfl this, ← mul_sum]
        rw [Prod.fst_sum] at hℬ1
        obtain ⟨c, hc⟩ := hℬ1
        rw [hc]
        exact ⟨c, by push_cast; ring⟩
      · rw [sum_biUnion (h𝒜disj.mono hℬ𝒜), Prod.snd_sum]
        have : ∀ t ∈ ℬ, (∑ i ∈ t, a i).2 = n * ((∑ i ∈ t, a i).2 / n) :=
          fun t ht => (Int.mul_ediv_cancel' (h𝒜 (hℬ𝒜 ht)).2.2.2).symm
        rw [sum_congr rfl this, ← mul_sum]
        rw [Prod.snd_sum] at hℬ2
        obtain ⟨c, hc⟩ := hℬ2
        rw [hc]
        exact ⟨c, by push_cast; ring⟩
    intro k hk
    induction k with
    | zero => exact ⟨∅, by simp⟩
    | succ k ih =>
    obtain ⟨𝒜, h𝒜card, h𝒜disj, h𝒜⟩ := ih (Nat.le_of_succ_le hk)
    have hrem : 4 * n - 3 ≤ #(s \ 𝒜.biUnion id) := by
      have h1 : #(𝒜.biUnion id) ≤ k * n := by
        calc #(𝒜.biUnion id) ≤ ∑ t ∈ 𝒜, #(id t) := card_biUnion_le
          _ = k * n := by
            simp only [id]
            rw [sum_const_nat fun t ht => (h𝒜 ht).2.1, h𝒜card]
      have h2 : #s - #(𝒜.biUnion id) ≤ #(s \ 𝒜.biUnion id) := le_card_sdiff _ _
      exact arith_aux m n k _ _ _ hs h1 h2 hk hm
    obtain ⟨t₀, ht₀, ht₀card, ht₀sum1, ht₀sum2⟩ := ihn a _ hrem
    have : t₀ ∉ 𝒜 := by
      rintro h
      obtain rfl : n = 0 := by
        simpa [← card_eq_zero, ht₀card] using sdiff_disjoint.mono ht₀ <| subset_biUnion_of_mem id h
      omega
    refine ⟨𝒜.cons t₀ this, by rw [card_cons, h𝒜card], ?_, ?_⟩
    · simp only [cons_eq_insert, coe_insert, Set.pairwise_insert_of_symm, mem_coe, ne_eq]
      exact ⟨h𝒜disj, fun t ht _ => sdiff_disjoint.mono ht₀ <| subset_biUnion_of_mem id ht⟩
    · simp only [cons_eq_insert, mem_insert, forall_eq_or_imp, and_assoc]
      exact ⟨ht₀.trans sdiff_subset, ht₀card, ht₀sum1, ht₀sum2, h𝒜⟩

end P8

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  obtain ⟨t, -, ht, h1, h2⟩ := P8.kemnitz_int n
    (fun i => (((f i).1.cast : ℤ), ((f i).2.cast : ℤ))) univ (by simp)
  refine ⟨t, ht, ?_⟩
  rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Prod.fst_sum] at h1
  rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Prod.snd_sum] at h2
  push_cast at h1 h2
  ext
  · rw [Prod.fst_sum]; exact h1
  · rw [Prod.snd_sum]; exact h2
